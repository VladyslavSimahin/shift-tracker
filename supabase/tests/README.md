Проверка SQL на настоящем Postgres (WASM):
```
mkdir /tmp/pg && cd /tmp/pg && npm i @electric-sql/pglite && cp <repo>/supabase/tests/sql.test.mjs t.mjs && echo '{"type":"module"}' > package.json
node t.mjs <repo>
```
Проверяет RLS, лимиты бесплатного тарифа, админские функции и то, что обычный пользователь не может их вызвать (55 проверок).
