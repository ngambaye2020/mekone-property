locals {
  workflow_arn = aws_lambda_function.function["workflow"].arn

  retry = [{
    ErrorEquals     = ["States.ALL"]
    IntervalSeconds = 3
    MaxAttempts     = 3
    BackoffRate     = 2
    JitterStrategy  = "FULL"
  }]

  # One vendor check. If it still fails after the retries, the result says so and a manager reviews the application.
  check = { for step in ["screening", "income"] : step => {
    StartAt = step
    States = {
      (step) = {
        Type       = "Task"
        Resource   = local.workflow_arn
        Parameters = { step = step, "applicationId.$" = "$.applicationId" }
        Retry      = local.retry
        Catch      = [{ ErrorEquals = ["States.ALL"], Next = "${step} unavailable" }]
        End        = true
      }
      "${step} unavailable" = { Type = "Pass", Result = { unavailable = true }, End = true }
    }
  } }
}

resource "aws_sfn_state_machine" "screening" {
  name     = "${local.name}-screening"
  role_arn = aws_iam_role.workflow.arn

  definition = jsonencode({
    Comment        = "Checks an applicant with both vendors at once, then applies the approval rules"
    StartAt        = "Run checks"
    TimeoutSeconds = 900
    States = {
      "Run checks" = {
        Type       = "Parallel"
        Branches   = [local.check.screening, local.check.income]
        ResultPath = "$.results"
        Next       = "Decide"
      }
      "Decide" = {
        Type     = "Task"
        Resource = local.workflow_arn
        Parameters = {
          step              = "decide"
          "applicationId.$" = "$.applicationId"
          "results.$"       = "$.results"
        }
        Retry = local.retry
        End   = true
      }
    }
  })

  depends_on = [aws_iam_role_policy.workflow]
}

# Step Functions and EventBridge Scheduler each get a role that can only invoke one function.
data "aws_iam_policy_document" "invoker_trust" {
  for_each = toset(["states", "scheduler"])
  statement {
    actions = ["sts:AssumeRole"]
    principals {
      type        = "Service"
      identifiers = ["${each.key}.amazonaws.com"]
    }
    condition {
      test     = "StringEquals"
      variable = "aws:SourceAccount"
      values   = [local.account_id]
    }
  }
}

resource "aws_iam_role" "workflow" {
  name                 = "${local.name}-state-machine"
  assume_role_policy   = data.aws_iam_policy_document.invoker_trust["states"].json
  permissions_boundary = var.permissions_boundary_arn
}

resource "aws_iam_role_policy" "workflow" {
  name = "invoke"
  role = aws_iam_role.workflow.id
  policy = jsonencode({
    Version   = "2012-10-17"
    Statement = [{ Effect = "Allow", Action = "lambda:InvokeFunction", Resource = local.workflow_arn }]
  })
}

resource "aws_iam_role" "scheduler" {
  name                 = "${local.name}-scheduler"
  assume_role_policy   = data.aws_iam_policy_document.invoker_trust["scheduler"].json
  permissions_boundary = var.permissions_boundary_arn
}

resource "aws_iam_role_policy" "scheduler" {
  name = "invoke"
  role = aws_iam_role.scheduler.id
  policy = jsonencode({
    Version   = "2012-10-17"
    Statement = [{ Effect = "Allow", Action = "lambda:InvokeFunction", Resource = aws_lambda_function.function["jobs"].arn }]
  })
}

# hourly: ends unit holds that ran out. daily: charges rent and reminds managers about deposits.
resource "aws_scheduler_schedule" "job" {
  for_each                     = { hourly = "cron(5 * * * ? *)", daily = "cron(0 8 * * ? *)" }
  name                         = "${local.name}-${each.key}"
  schedule_expression          = each.value
  schedule_expression_timezone = "America/New_York"

  flexible_time_window {
    mode = "OFF"
  }

  target {
    arn      = aws_lambda_function.function["jobs"].arn
    role_arn = aws_iam_role.scheduler.arn
    input    = jsonencode({ job = each.key })
  }

  depends_on = [aws_iam_role_policy.scheduler]
}
