locals {
  dist = "${path.module}/../../../apps/api/dist"

  shared_env = {
    STAGE                   = var.stage
    TABLE_NAME              = aws_dynamodb_table.main.name
    FILES_BUCKET            = aws_s3_bucket.files.id
    SITE_URL                = local.site_url
    PAYMENT_PROVIDER        = var.payment_provider
    STRIPE_PARAMETER_PREFIX = local.stripe_prefix
  }

  functions = {
    graphql  = { memory = 1024, timeout = 28 }
    webhook  = { memory = 512, timeout = 28 }
    workflow = { memory = 512, timeout = 28 }
    jobs     = { memory = 512, timeout = 600 }
  }

  # Kept apart from shared_env, because the state machine itself depends on the workflow function.
  extra_env = {
    graphql = {
      SCREENING_STATE_MACHINE_ARN = local.state_machine_arn
      USER_POOL_ID                = aws_cognito_user_pool.main.id
      USER_POOL_CLIENT_ID         = aws_cognito_user_pool_client.web.id
    }
    webhook  = { SCREENING_STATE_MACHINE_ARN = local.state_machine_arn }
    workflow = {}
    jobs     = {}
  }

  state_machine_arn = "arn:aws:states:${var.region}:${local.account_id}:stateMachine:${local.name}-screening"
}

data "archive_file" "function" {
  for_each    = local.functions
  type        = "zip"
  source_dir  = "${local.dist}/${each.key}"
  output_path = "${path.module}/.build/${each.key}.zip"
}

resource "aws_cloudwatch_log_group" "function" {
  for_each          = local.functions
  name              = "/aws/lambda/${local.name}-${each.key}"
  retention_in_days = var.log_retention_days
}

resource "aws_lambda_function" "function" {
  for_each         = local.functions
  function_name    = "${local.name}-${each.key}"
  role             = aws_iam_role.function[each.key].arn
  runtime          = "nodejs24.x"
  architectures    = ["arm64"]
  handler          = "index.handler"
  filename         = data.archive_file.function[each.key].output_path
  source_code_hash = data.archive_file.function[each.key].output_base64sha256
  memory_size      = each.value.memory
  timeout          = each.value.timeout

  environment {
    variables = merge(local.shared_env, local.extra_env[each.key])
  }

  tracing_config {
    mode = "Active"
  }

  depends_on = [aws_cloudwatch_log_group.function, aws_iam_role_policy.function]
}

data "aws_iam_policy_document" "lambda_trust" {
  statement {
    actions = ["sts:AssumeRole"]
    principals {
      type        = "Service"
      identifiers = ["lambda.amazonaws.com"]
    }
  }
}

resource "aws_iam_role" "function" {
  for_each             = local.functions
  name                 = "${local.name}-${each.key}"
  assume_role_policy   = data.aws_iam_policy_document.lambda_trust.json
  permissions_boundary = var.permissions_boundary_arn
}

data "aws_iam_policy_document" "function" {
  for_each = local.functions

  statement {
    sid       = "Data"
    actions   = ["dynamodb:GetItem", "dynamodb:Query", "dynamodb:PutItem"]
    resources = [aws_dynamodb_table.main.arn, "${aws_dynamodb_table.main.arn}/index/gsi1"]
  }
  statement {
    sid       = "Logs"
    actions   = ["logs:CreateLogStream", "logs:PutLogEvents"]
    resources = ["${aws_cloudwatch_log_group.function[each.key].arn}:*"]
  }
  statement {
    sid       = "Tracing"
    actions   = ["xray:PutTraceSegments", "xray:PutTelemetryRecords"]
    resources = ["*"] # X-Ray has no resource-level permissions for these.
  }

  dynamic "statement" {
    for_each = each.key == "graphql" ? [1] : []
    content {
      sid       = "Files"
      actions   = ["s3:GetObject", "s3:PutObject"]
      resources = ["${aws_s3_bucket.files.arn}/*"]
    }
  }
  dynamic "statement" {
    # Without this, S3 answers "forbidden" instead of "not found" when a photo isn't uploaded yet.
    for_each = each.key == "graphql" ? [1] : []
    content {
      sid       = "FilesList"
      actions   = ["s3:ListBucket"]
      resources = [aws_s3_bucket.files.arn]
    }
  }
  dynamic "statement" {
    for_each = contains(["graphql", "webhook"], each.key) ? [1] : []
    content {
      sid       = "StartScreening"
      actions   = ["states:StartExecution"]
      resources = [local.state_machine_arn]
    }
  }
  dynamic "statement" {
    for_each = var.payment_provider == "stripe" ? [1] : []
    content {
      sid       = "StripeKeys"
      actions   = ["ssm:GetParameters"]
      resources = ["arn:aws:ssm:${var.region}:${local.account_id}:parameter${local.stripe_prefix}/*"]
    }
  }
}

resource "aws_iam_role_policy" "function" {
  for_each = local.functions
  name     = "access"
  role     = aws_iam_role.function[each.key].id
  policy   = data.aws_iam_policy_document.function[each.key].json
}
