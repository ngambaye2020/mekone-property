resource "aws_sns_topic" "alarms" {
  name = "${local.name}-alarms"
}

resource "aws_sns_topic_subscription" "email" {
  count     = var.alarm_email == "" ? 0 : 1
  topic_arn = aws_sns_topic.alarms.arn
  protocol  = "email"
  endpoint  = var.alarm_email
}

# One alarm for all functions, because each alarm above the free 10 per account costs money.
resource "aws_cloudwatch_metric_alarm" "function_errors" {
  alarm_name          = "${local.name}-function-errors"
  alarm_description   = "A Lambda function failed. Look in its log group for level = error."
  comparison_operator = "GreaterThanThreshold"
  evaluation_periods  = 1
  threshold           = 0
  treat_missing_data  = "notBreaching"
  alarm_actions       = [aws_sns_topic.alarms.arn]

  metric_query {
    id          = "total"
    expression  = "SUM(METRICS())"
    label       = "Function errors"
    return_data = true
  }

  dynamic "metric_query" {
    for_each = local.functions
    content {
      id = metric_query.key
      metric {
        namespace   = "AWS/Lambda"
        metric_name = "Errors"
        period      = 300
        stat        = "Sum"
        dimensions  = { FunctionName = "${local.name}-${metric_query.key}" }
      }
    }
  }
}

locals {
  alarms = {
    api-5xx = {
      text       = "The API is returning server errors."
      namespace  = "AWS/ApiGateway"
      metric     = "5xx"
      dimensions = { ApiId = aws_apigatewayv2_api.main.id }
    }
    screening-failed = {
      text       = "A screening run failed, so an application may be stuck in Screening."
      namespace  = "AWS/States"
      metric     = "ExecutionsFailed"
      dimensions = { StateMachineArn = aws_sfn_state_machine.screening.arn }
    }
    deposit-overdue = {
      text       = "A security deposit is past its return deadline."
      namespace  = local.metric_namespace
      metric     = "DepositOverdue"
      dimensions = { Stage = var.stage }
    }
    payment-returned = {
      text       = "A bank returned a payment that had cleared."
      namespace  = local.metric_namespace
      metric     = "PaymentReturned"
      dimensions = { Stage = var.stage }
    }
  }
}

resource "aws_cloudwatch_metric_alarm" "single" {
  for_each            = local.alarms
  alarm_name          = "${local.name}-${each.key}"
  alarm_description   = each.value.text
  namespace           = each.value.namespace
  metric_name         = each.value.metric
  dimensions          = each.value.dimensions
  statistic           = "Sum"
  period              = 300
  evaluation_periods  = 1
  threshold           = 0
  comparison_operator = "GreaterThanThreshold"
  treat_missing_data  = "notBreaching"
  alarm_actions       = [aws_sns_topic.alarms.arn]
}

resource "aws_cloudwatch_dashboard" "main" {
  dashboard_name = local.name
  dashboard_body = jsonencode({
    widgets = [
      {
        type = "metric", x = 0, y = 0, width = 12, height = 6
        properties = {
          title  = "Function errors", region = var.region, stat = "Sum", period = 300
          metrics = [for f in keys(local.functions) : ["AWS/Lambda", "Errors", "FunctionName", "${local.name}-${f}"]]
        }
      },
      {
        type = "metric", x = 12, y = 0, width = 12, height = 6
        properties = {
          title = "API latency (ms)", region = var.region, period = 300
          metrics = [
            ["AWS/ApiGateway", "Latency", "ApiId", aws_apigatewayv2_api.main.id, { stat = "p50" }],
            ["AWS/ApiGateway", "Latency", "ApiId", aws_apigatewayv2_api.main.id, { stat = "p95" }],
          ]
        }
      },
      {
        type = "metric", x = 0, y = 6, width = 12, height = 6
        properties = {
          title = "Applications and money", region = var.region, stat = "Sum", period = 86400
          metrics = [for m in [
            "ApplicationAutoApproved", "ApplicationFlagged", "RentCharged", "PaymentReturned", "DepositRefunded", "DepositOverdue",
          ] : [local.metric_namespace, m, "Stage", var.stage]]
        }
      },
      {
        type = "log", x = 12, y = 6, width = 12, height = 6
        properties = {
          title = "Recent errors", region = var.region, view = "table"
          query = join(" | ", concat(
            [for f in keys(local.functions) : "SOURCE '/aws/lambda/${local.name}-${f}'"],
            ["fields @timestamp, message, error", "filter level = 'error'", "sort @timestamp desc", "limit 20"],
          ))
        }
      },
    ]
  })
}
