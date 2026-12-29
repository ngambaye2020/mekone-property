# Run once per AWS account by scripts/setup.sh. It creates the roles that GitHub Actions uses to deploy.
terraform {
  required_version = ">= 1.11"
  required_providers {
    aws = {
      source  = "hashicorp/aws"
      version = "~> 6.75"
    }
  }
  backend "s3" {
    key          = "bootstrap/terraform.tfstate"
    region       = "us-east-2"
    use_lockfile = true
    encrypt      = true
  }
}

provider "aws" {
  region = var.region
  default_tags {
    tags = {
      Project   = var.project
      ManagedBy = "terraform"
    }
  }
}

variable "project" {
  type    = string
  default = "mekone-property"
}
variable "region" {
  type    = string
  default = "us-east-2"
}
variable "state_bucket" {
  type = string
}
variable "github_subject_prefix" {
  type        = string
  description = <<-EOT
    repo:OWNER@OWNER_ID/REPO@REPO_ID. GitHub puts these permanent ids in the tokens of repositories created after
    July 15, 2026, so someone who later takes over the same name can't deploy here.
  EOT
  validation {
    condition     = can(regex("^repo:[^@/*]+@[0-9]+/[^@/*]+@[0-9]+$", var.github_subject_prefix))
    error_message = "Use the form repo:OWNER@OWNER_ID/REPO@REPO_ID, with no wildcards."
  }
}

data "aws_caller_identity" "current" {}

# An account can have only one provider for GitHub, and other projects may share it. setup.sh creates it if needed.
data "aws_iam_openid_connect_provider" "github" {
  url = "https://token.actions.githubusercontent.com"
}

locals {
  account = data.aws_caller_identity.current.account_id
  stages  = toset(["dev", "prod"])
  prefix  = { for s in local.stages : s => "${var.project}-${s}" }
}

# The most that any role in a stage can ever do, even if a deployment gives it a wider policy.
data "aws_iam_policy_document" "boundary" {
  for_each = local.stages
  statement {
    actions = [
      "dynamodb:GetItem", "dynamodb:Query", "dynamodb:PutItem",
      "s3:GetObject", "s3:PutObject", "s3:ListBucket",
      "lambda:InvokeFunction", "states:StartExecution", "ssm:GetParameters",
      "logs:CreateLogStream", "logs:PutLogEvents",
    ]
    resources = [
      "arn:aws:dynamodb:${var.region}:${local.account}:table/${local.prefix[each.key]}",
      "arn:aws:dynamodb:${var.region}:${local.account}:table/${local.prefix[each.key]}/index/*",
      "arn:aws:s3:::${local.prefix[each.key]}-files-${local.account}",
      "arn:aws:s3:::${local.prefix[each.key]}-files-${local.account}/*",
      "arn:aws:lambda:${var.region}:${local.account}:function:${local.prefix[each.key]}-*",
      "arn:aws:states:${var.region}:${local.account}:stateMachine:${local.prefix[each.key]}-*",
      "arn:aws:ssm:${var.region}:${local.account}:parameter/${local.prefix[each.key]}/*",
      "arn:aws:logs:${var.region}:${local.account}:log-group:/aws/lambda/${local.prefix[each.key]}-*",
    ]
  }
  statement {
    actions   = ["xray:PutTraceSegments", "xray:PutTelemetryRecords"]
    resources = ["*"]
  }
}

resource "aws_iam_policy" "boundary" {
  for_each = local.stages
  name     = "${var.project}-boundary-${each.key}"
  policy   = data.aws_iam_policy_document.boundary[each.key].json
}

data "aws_iam_policy_document" "github_trust" {
  for_each = local.stages
  statement {
    actions = ["sts:AssumeRoleWithWebIdentity"]
    principals {
      type        = "Federated"
      identifiers = [data.aws_iam_openid_connect_provider.github.arn]
    }
    condition {
      test     = "StringEquals"
      variable = "token.actions.githubusercontent.com:aud"
      values   = ["sts.amazonaws.com"]
    }
    condition {
      test     = "StringEquals"
      variable = "token.actions.githubusercontent.com:sub"
      values   = ["${var.github_subject_prefix}:environment:${each.key}"]
    }
  }
}

resource "aws_iam_role" "deploy" {
  for_each           = local.stages
  name               = "${var.project}-deploy-${each.key}"
  assume_role_policy = data.aws_iam_policy_document.github_trust[each.key].json
}

data "aws_iam_policy_document" "deploy" {
  for_each = local.stages

  statement {
    sid       = "State"
    actions   = ["s3:GetObject", "s3:PutObject", "s3:DeleteObject"]
    resources = ["arn:aws:s3:::${var.state_bucket}/${each.key}/*"]
  }
  statement {
    sid       = "StateList"
    actions   = ["s3:ListBucket"]
    resources = ["arn:aws:s3:::${var.state_bucket}"]
  }
  statement {
    sid     = "StageResources"
    actions = ["s3:*", "dynamodb:*", "lambda:*", "states:*", "scheduler:*", "sns:*", "logs:*", "cloudwatch:*"]
    resources = [
      "arn:aws:s3:::${local.prefix[each.key]}-*",
      "arn:aws:dynamodb:${var.region}:${local.account}:table/${local.prefix[each.key]}",
      "arn:aws:dynamodb:${var.region}:${local.account}:table/${local.prefix[each.key]}/*",
      "arn:aws:lambda:${var.region}:${local.account}:function:${local.prefix[each.key]}-*",
      "arn:aws:states:${var.region}:${local.account}:stateMachine:${local.prefix[each.key]}-*",
      "arn:aws:scheduler:${var.region}:${local.account}:schedule/default/${local.prefix[each.key]}-*",
      "arn:aws:sns:${var.region}:${local.account}:${local.prefix[each.key]}-*",
      "arn:aws:logs:${var.region}:${local.account}:log-group:/aws/lambda/${local.prefix[each.key]}-*",
      "arn:aws:logs:${var.region}:${local.account}:log-group:/aws/apigateway/${local.prefix[each.key]}*",
      "arn:aws:cloudwatch:${var.region}:${local.account}:alarm:${local.prefix[each.key]}-*",
      "arn:aws:cloudwatch::${local.account}:dashboard/${local.prefix[each.key]}",
    ]
  }
  # These services give new resources random ids, so names can't limit them. Use two AWS accounts for a harder split.
  statement {
    sid       = "UnnamedResources"
    actions   = ["cloudfront:*", "cognito-idp:*", "apigateway:*"]
    resources = ["*"]
  }
  statement {
    sid = "AccountWideCalls"
    actions = [
      "logs:DescribeLogGroups", "logs:CreateLogDelivery", "logs:GetLogDelivery", "logs:UpdateLogDelivery",
      "logs:DeleteLogDelivery", "logs:ListLogDeliveries", "logs:PutResourcePolicy", "logs:DescribeResourcePolicies",
      "states:ValidateStateMachineDefinition", "cloudwatch:DescribeAlarms",
    ]
    resources = ["*"]
  }
  statement {
    sid = "Roles"
    actions = [
      "iam:GetRole", "iam:DeleteRole", "iam:TagRole", "iam:UntagRole", "iam:UpdateAssumeRolePolicy",
      "iam:ListRolePolicies", "iam:ListAttachedRolePolicies", "iam:ListInstanceProfilesForRole", "iam:ListRoleTags",
      "iam:GetRolePolicy", "iam:DeleteRolePolicy",
    ]
    resources = ["arn:aws:iam::${local.account}:role/${local.prefix[each.key]}-*"]
  }
  # New roles and policies are only allowed together with the boundary, so this role can't grant itself more.
  statement {
    sid       = "RolesWithBoundary"
    actions   = ["iam:CreateRole", "iam:PutRolePolicy"]
    resources = ["arn:aws:iam::${local.account}:role/${local.prefix[each.key]}-*"]
    condition {
      test     = "StringEquals"
      variable = "iam:PermissionsBoundary"
      values   = [aws_iam_policy.boundary[each.key].arn]
    }
  }
  statement {
    sid       = "PassRoles"
    actions   = ["iam:PassRole"]
    resources = ["arn:aws:iam::${local.account}:role/${local.prefix[each.key]}-*"]
    condition {
      test     = "StringEquals"
      variable = "iam:PassedToService"
      values   = ["lambda.amazonaws.com", "states.amazonaws.com", "scheduler.amazonaws.com"]
    }
  }
}

resource "aws_iam_role_policy" "deploy" {
  for_each = local.stages
  name     = "deploy"
  role     = aws_iam_role.deploy[each.key].id
  policy   = data.aws_iam_policy_document.deploy[each.key].json
}

output "deploy_role_arns" {
  value = { for s in local.stages : s => aws_iam_role.deploy[s].arn }
}
