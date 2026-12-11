-- Instalacion completa de la base de datos La Cima Padel Club.
-- Ejecutar desde la raiz del proyecto:
-- psql -U postgres -d lacima -f database/000_install_all.sql
\ir 001_initial_schema.sql
\ir 002_memberships.sql
\ir 003_sponsors.sql
\ir 004_operations.sql
\ir 005_usernames_and_folios.sql
\ir 006_catalog_updates.sql
\ir 007_admin_and_passwords.sql
\ir 008_cashier_pos_only.sql
\ir 009_user_management_sessions.sql
\ir 010_rental_products.sql
\ir 011_francisco_admin.sql
\ir 012_deactivate_demo_sponsors.sql
\ir 013_open_accounts.sql
\ir 014_user_cash_sessions.sql
\ir 015_open_account_payments.sql
\ir 016_department_pos_users.sql
\ir 017_snack_beverage_smoothie_users.sql
\ir 018_fix_open_cash_session_index.sql
\ir 019_cash_payment_currency.sql
\ir 020_cuts_role.sql
