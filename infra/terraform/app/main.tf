locals {
  name       = "${var.project}-${var.stage}"
  account_id = data.aws_caller_identity.current.account_id
  # Prod data is protected against deletion. Dev can be removed at any time.
  protect = var.stage == "prod" && !var.allow_destroy

  site_url         = "https://${aws_cloudfront_distribution.web.domain_name}"
  files_bucket     = "${local.name}-files-${local.account_id}"
  stripe_prefix    = "/${local.name}/stripe"
  metric_namespace = "MekoneProperty"
}
