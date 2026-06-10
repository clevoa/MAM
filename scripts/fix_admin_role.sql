-- Fix: Corrige o role do usuário admin para ADMIN
-- Necessário quando o TypeORM synchronize adicionou a coluna role com default REGULAR
-- para usuários já existentes no banco antes da feature de permissões.

UPDATE users 
SET role = 'ADMIN' 
WHERE email = 'admin@dropmidia.local' AND role != 'ADMIN';

-- Confirmação
SELECT id, email, role, is_active, created_at 
FROM users 
ORDER BY created_at;
