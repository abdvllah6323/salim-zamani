# Live attack report

2026-12-14T21:35:57.579Z

**36/36 passed**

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
| PASS | Cannot create order directly | 400 | `{"code":"PGRST204","details":null,"hint":null,"message":"Could not find the 'total_ngn' column of 'orders' in the schema cache"}` |
| PASS | Cannot create product | 401 | `{"code":"42501","details":null,"hint":"Grant the required privileges to the current role with: GRANT INSERT ON public.products TO anon;","me` |
| PASS | Cannot edit products | 401 | `{"code":"42501","details":null,"hint":"Grant the required privileges to the current role with: GRANT SELECT, UPDATE ON public.products TO an` |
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
| PASS | Tracking: random token finds nothing | 200 | `[]` |
| PASS | Tracking: injection attempt finds nothing | 200 | `[]` |
| PASS | Tracking: cannot list orders by status | 401 | `{"code":"42501","details":null,"hint":"Grant the required privileges to the current role with: GRANT SELECT ON public.orders TO anon;","mess` |
| PASS | Admin stats closed to the public | 401 | `{"code":"42501","details":null,"hint":null,"message":"permission denied for function admin_stats"}` |
| PASS | Admin status closed to the public | 401 | `{"code":"42501","details":null,"hint":null,"message":"permission denied for function admin_status"}` |
| PASS | Admin page not indexed | 200 | `User-agent: * Disallow: /salim-zamani/admin/ Disallow: /salim-zamani/track/ Disallow: /salim-zamani/checkout/ Disallow: /salim-zamani/qr/ ` |
| PASS | Order function: other websites blocked | 403 | `{"ok":false,"error":"The security check failed. Please refresh the page and try again. (invalid-input-response)"}` |
| PASS | Order function: plain-http origin refused | 403 | `{"ok":false,"error":"Forbidden."}` |
| PASS | Order function: fake robot-check token refused | 403 | `{"ok":false,"error":"The security check failed. Please refresh the page and try again. (invalid-input-response)"}` |
| PASS | Order function: no robot-check token refused | 400 | `{"ok":false,"error":"Please complete the security check."}` |
| PASS | Order function: honeypot refused | 400 | `{"ok":false,"error":"Invalid request."}` |
| PASS | Order function: GET refused | 405 | `{"ok":false,"error":"Method not allowed."}` |
| PASS | Order function: huge body refused | 413 | `{"ok":false,"error":"Request too large."}` |
| PASS | Website is up with CSP | 200 | `<!DOCTYPE html><html lang="en" data-theme="light"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-sca` |
