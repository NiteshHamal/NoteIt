.DEFAULT_GOAL := help
COMPOSE := docker compose --env-file .env.docker

.PHONY: help setup serve test lint fix build up down logs ps migrate shell user

help: ## Show available targets
	@grep -E '^[a-zA-Z_-]+:.*?## ' $(MAKEFILE_LIST) | awk 'BEGIN {FS = ":.*?## "}; {printf "  \033[36m%-10s\033[0m %s\n", $$1, $$2}'

## ---- Local development ----
setup: ## Install deps, create .env + SQLite database, migrate and seed the demo user
	composer install
	[ -f .env ] || cp .env.example .env
	php artisan key:generate
	touch database/database.sqlite
	php artisan migrate --seed

serve: ## Run the Laravel development server
	php artisan serve

test: ## Run the PHPUnit suite
	php artisan test

lint: ## Check code style (Pint)
	vendor/bin/pint --test

fix: ## Fix code style (Pint)
	vendor/bin/pint

## ---- Containers ----
build: ## Build the production image
	$(COMPOSE) build

up: ## Start the stack (app, scheduler, mysql)
	$(COMPOSE) up -d

down: ## Stop the stack
	$(COMPOSE) down

logs: ## Tail container logs
	$(COMPOSE) logs -f --tail=100

ps: ## Show container status
	$(COMPOSE) ps

migrate: ## Run migrations in the app container
	$(COMPOSE) exec app php artisan migrate --force

shell: ## Open a shell in the app container
	$(COMPOSE) exec app sh

user: ## Create a user or reset a password in the app container: make user EMAIL=you@example.com
	$(COMPOSE) exec app php artisan noteit:user $(EMAIL)
