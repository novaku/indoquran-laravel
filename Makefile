.DEFAULT_GOAL := help

COLOR_RESET   = \033[0m
COLOR_INFO    = \033[36m
COLOR_SUCCESS = \033[1;32m
COLOR_WARNING = \033[1;33m

PORT ?= 8000

.PHONY: help run stop build watch install migrate test pint clear sitemap sitemap-all sitemap-artikel sitemap-validate sitemap-submit logs

help: ## Menampilkan daftar perintah yang tersedia
	@echo "$(COLOR_SUCCESS)IndoQuran - Makefile Commands:$(COLOR_RESET)"
	@echo ""
	@grep -E '^[a-zA-Z_-]+:.*?## .*$$' $(MAKEFILE_LIST) | awk 'BEGIN {FS = ":.*?## "}; {printf "  $(COLOR_INFO)%-18s$(COLOR_RESET) %s\n", $$1, $$2}'
	@echo ""

## Development
run: ## Start Laravel server (port 8000), bersihkan cache & buka browser otomatis
	@echo "$(COLOR_WARNING)🌐 Starting Laravel development server on port $(PORT)...$(COLOR_RESET)"
	@php artisan cache:clear > /dev/null 2>&1 || true
	@php artisan config:clear > /dev/null 2>&1 || true
	@php artisan route:clear > /dev/null 2>&1 || true
	@php artisan view:clear > /dev/null 2>&1 || true
	@bash -c '\
		php artisan serve --port=$(PORT) & \
		LARAVEL_PID=$$!; \
		trap "kill $$LARAVEL_PID 2>/dev/null || true; exit 0" INT TERM; \
		echo "$(COLOR_WARNING)⏳ Waiting for Laravel to start...$(COLOR_RESET)"; \
		sleep 3; \
		echo "$(COLOR_SUCCESS)🌐 Opening browser at http://127.0.0.1:$(PORT)$(COLOR_RESET)"; \
		open "http://127.0.0.1:$(PORT)"; \
		echo "$(COLOR_SUCCESS)✅ Laravel server started successfully on port $(PORT)!$(COLOR_RESET)"; \
		echo "$(COLOR_WARNING)💡 Press Ctrl+C to stop server$(COLOR_RESET)"; \
		wait $$LARAVEL_PID \
	'

stop: ## Stop seluruh proses server lokal (Laravel & Vite)
	@echo "$(COLOR_WARNING)🛑 Stopping development servers...$(COLOR_RESET)"
	@-pkill -f "php artisan serve" 2>/dev/null || true
	@-pkill -f "vite" 2>/dev/null || true
	@-pkill -f "npm run dev" 2>/dev/null || true
	@echo "$(COLOR_SUCCESS)✅ All development servers stopped$(COLOR_RESET)"

build: ## Build aset frontend untuk production
	@echo "$(COLOR_WARNING)🏗️  Building assets for production...$(COLOR_RESET)"
	npm run build
	@echo "$(COLOR_SUCCESS)✅ Assets built successfully!$(COLOR_RESET)"

watch: ## Jalankan Vite dev server (hot reload aset frontend)
	npm run dev

## Setup, Database & Maintenance
install: ## Install dependensi Composer dan NPM
	composer install
	npm install

migrate: ## Jalankan migrasi database
	php artisan migrate

test: ## Jalankan seluruh PHPUnit test suite
	php artisan test

pint: ## Format kode PHP dengan Laravel Pint
	./vendor/bin/pint

clear: ## Bersihkan seluruh cache Laravel
	php artisan optimize:clear

sitemap: ## Generate sitemap produksi
	php artisan sitemap:generate --production

sitemap-all: ## Generate/sync seluruh sitemap modular (main, artikel, juz, halaman, hadits, index)
	php artisan sitemap:generate-comprehensive --production

sitemap-artikel: ## Sync sitemap-artikel.xml dengan semua artikel aktif
	php artisan sitemap:sync-artikel --production

sitemap-validate: ## Validasi seluruh file sitemap produksi
	php artisan sitemap:validate --production

sitemap-submit: ## Submit sitemap ke Google Search Console
	php artisan sitemap:submit-to-google

logs: ## Pantau log aplikasi (storage/logs/laravel.log)
	tail -f storage/logs/laravel.log
