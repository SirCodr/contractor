import pg from 'pg'
const p = new pg.Pool({ connectionString: process.env.DATABASE_URL_UNPOOLED })
try {
  const result = await p.query("select table_name, column_name, data_type, is_nullable from information_schema.columns where table_schema='public' and table_name in ('user','account','session','verification') order by table_name, ordinal_position")
  for (const row of result.rows) console.log(`${row.table_name}.${row.column_name} ${row.data_type} ${row.is_nullable}`)
} finally { await p.end() }
