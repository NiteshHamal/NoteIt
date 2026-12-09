.DEFAULT_GOAL := help

.PHONY: help setup serve test lint fix user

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

user: ## Create a user or reset a password: make user EMAIL=you@example.com
	php artisan noteit:user $(EMAIL)
