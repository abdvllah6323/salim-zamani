# Live attack report

2026-11-29T16:58:06.015Z

**29/29 passed**

| Result | Check | HTTP | Response |
|---|---|---|---|
| PASS | Public can list categories | 200 | `[{"id":1,"name":"Sofas"}, {"id":2,"name":"Chairs"}, {"id":3,"name":"Beds & bed frames"}, {"id":4,"name":"Wardrobes"}, {"id":5,"name"` |
| PASS | Public can read live products | 200 | `[]` |
| PASS | Hidden product columns blocked | 401 | `{"code":"42501","details":null,"hint":"Grant the required privileges to the current role with: GRANT SELECT ON public.products TO anon;","me` |
| PASS | Cannot filter by hidden column | 401 | `{"code":"42501","details":null,"hint":"Grant the required privileges to the current role with: GRANT SELECT ON public.products TO anon;","me` |
| PASS | Cannot read hidden products by id trick | 401 | `{"code":"42501","details":null,"hint":"Grant the required privileges to the current role with: GRANT SELECT ON public.products TO anon;","me` |
| PASS | select=* on products blocked | 401 | `{"code":"42501","details":null,"hint":"Grant the required privileges to the current role with: GRANT SELECT ON public.products TO anon;","me` |
| PASS | Orders unreadable | 401 | `{"code":"42501","details":null,"hint":"Grant the required privileges to the current role with: GRANT SELECT ON public.orders TO anon;","mess` |
| PASS | Order items unreadable | 401 | `{"code":"42501","details":null,"hint":"Grant the required privileges to the current role with: GRANT SELECT ON public.order_items TO anon;",` |
| PASS | Cannot create order directly | 401 | `{"code":"42501","details":null,"hint":"Grant the required privileges to the current role with: GRANT INSERT ON public.orders TO anon;","mess` |
| PASS | Cannot create product | 401 | `{"code":"42501","details":null,"hint":"Grant the required privileges to the current role with: GRANT INSERT ON public.products TO anon;","me` |
| PASS | Cannot change prices | 401 | `{"code":"42501","details":null,"hint":"Grant the required privileges to the current role with: GRANT SELECT, UPDATE ON public.products TO an` |
| PASS | Cannot delete products | 401 | `{"code":"42501","details":null,"hint":"Grant the required privileges to the current role with: GRANT SELECT, DELETE ON public.products TO an` |
| PASS | Cannot add categories | 401 | `{"code":"42501","details":null,"hint":"Grant the required privileges to the current role with: GRANT INSERT ON public.categories TO anon;","` |
| PASS | Cannot call place_order | 401 | `{"code":"42501","details":null,"hint":null,"message":"permission denied for function place_order"}` |
| PASS | Cannot call is_admin | 406 | `{"code":"PGRST106","details":null,"hint":"Only the following schemas are exposed: public, graphql_public","message":"Invalid schema: private` |
| PASS | Admin list not exposed | 406 | `{"code":"PGRST106","details":null,"hint":"Only the following schemas are exposed: public, graphql_public","message":"Invalid schema: private` |
| PASS | Audit log not exposed | 406 | `{"code":"PGRST106","details":null,"hint":"Only the following schemas are exposed: public, graphql_public","message":"Invalid schema: private` |
| PASS | Sign-ups disabled | 422 | `{"code":422,"error_code":"signup_disabled","msg":"Signups not allowed for this instance"}` |
| PASS | Anonymous sign-in disabled | 422 | `{"code":422,"error_code":"anonymous_provider_disabled","msg":"Anonymous sign-ins are disabled"}` |
| PASS | Cannot list photo bucket | 200 | `[]` |
| PASS | Cannot upload photo | 400 | `{"statusCode":"403","error":"Unauthorized","message":"new row violates row-level security policy","code":"AccessDenied"}` |
| PASS | GraphQL endpoint gone | 200 | `{"errors": [{"message": "pg_graphql extension is not enabled."}]}` |
| PASS | Order function: other websites blocked | 404 | `{"code":"NOT_FOUND","message":"Requested function was not found"}` |
| PASS | Order function: fake robot-check token refused | 404 | `{"code":"NOT_FOUND","message":"Requested function was not found"}` |
| PASS | Order function: no robot-check token refused | 404 | `{"code":"NOT_FOUND","message":"Requested function was not found"}` |
| PASS | Order function: honeypot refused | 404 | `{"code":"NOT_FOUND","message":"Requested function was not found"}` |
| PASS | Order function: GET refused | 404 | `{"code":"NOT_FOUND","message":"Requested function was not found"}` |
| PASS | Order function: huge body refused | 404 | `{"code":"NOT_FOUND","message":"Requested function was not found"}` |
| PASS | Website is up with CSP | 200 | `<!DOCTYPE html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><meta name="r` |
