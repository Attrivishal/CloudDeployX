# AWS App Runner service: deploys the containerized CloudDeployX Web Playground with managed HTTPS and /health checks.
resource "aws_apprunner_service" "clouddeployx" {
  service_name = "${var.app_name}-${var.environment}"

  source_configuration {
    auto_deployments_enabled = false

    image_repository {
      image_identifier      = var.image_identifier
      image_repository_type = var.image_repository_type

      image_configuration {
        port = var.port
        runtime_environment_variables = {
          PORT     = var.port
          NODE_ENV = var.environment == "prod" ? "production" : "development"
        }
      }
    }
  }

  instance_configuration {
    cpu    = var.cpu
    memory = var.memory
  }

  health_check_configuration {
    protocol            = "HTTP"
    path                = "/health"
    interval            = 10
    timeout             = 5
    healthy_threshold   = 1
    unhealthy_threshold = 3
  }

  tags = {
    Project     = var.app_name
    Environment = var.environment
    ManagedBy   = "Terraform"
  }
}
