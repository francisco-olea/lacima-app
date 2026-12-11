BEGIN;

INSERT INTO app.permissions (code, description) VALUES
  ('cuts.view', 'Consultar los cortes de caja realizados')
ON CONFLICT (code) DO NOTHING;

INSERT INTO app.roles (code, name, description) VALUES
  ('cuts', 'Cortes', 'Acceso de consulta exclusivo a los cortes de caja realizados.')
ON CONFLICT (code) DO UPDATE SET
  name = EXCLUDED.name,
  description = EXCLUDED.description;

INSERT INTO app.role_permissions (role_id, permission_code)
SELECT r.id, p.code
FROM app.roles r
JOIN app.permissions p ON p.code = 'cuts.view'
WHERE r.code = 'cuts'
ON CONFLICT DO NOTHING;

COMMIT;

