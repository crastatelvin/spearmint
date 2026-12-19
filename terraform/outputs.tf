output "vpc_id" {
  value       = module.vpc.vpc_id
  description = "VPC ID"
}

output "rds_endpoint" {
  value       = aws_rds_cluster.main.endpoint
  description = "RDS cluster endpoint"
  sensitive   = true
}

output "redis_endpoint" {
  value       = aws_elasticache_replication_group.main.primary_endpoint_address
  description = "ElastiCache primary endpoint"
  sensitive   = true
}

output "alb_dns_name" {
  value       = aws_lb.main.dns_name
  description = "ALB DNS name"
}

output "ecs_cluster_name" {
  value       = aws_ecs_cluster.main.name
  description = "ECS cluster name"
}

output "ecs_service_name" {
  value       = aws_ecs_service.api.name
  description = "ECS service name"
}

output "cloudwatch_log_group" {
  value       = aws_cloudwatch_log_group.api.name
  description = "CloudWatch log group name"
}

output "secretsmanager_secret_arn" {
  value       = aws_secretsmanager_secret.app_secrets.arn
  description = "Secrets Manager secret ARN"
  sensitive   = true
}

output "task_role_arn" {
  value       = aws_iam_role.task.arn
  description = "ECS task role ARN"
}
