# Attacker test suite for supabase/migrations. Connects with PGHOST/PGPORT/PGUSER/PGPASSWORD.
# Run: psql -f supabase/tests/stub.sql, then every file in supabase/migrations in order, then python3 supabase/tests/attack.py
import subprocess, json, sys
A='aaaaaaaa-0000-0000-0000-000000000001'; N='bbbbbbbb-0000-0000-0000-000000000002'
S_NEW='cccccccc-0000-0000-0000-000000000001'; S_OLD='cccccccc-0000-0000-0000-000000000002'; S_N='cccccccc-0000-0000-0000-000000000003'
P1='11111111-1111-1111-1111-111111111111'; P2='22222222-2222-2222-2222-222222222222'; P3='33333333-3333-3333-3333-333333333333'
def run(role, claims, sql):
    pre = f"set role {role}; select set_config('request.jwt.claims', '{json.dumps(claims)}', false);" if role!='postgres' else ''
    r = subprocess.run(['psql','-X','-q','-t','-A','-v','ON_ERROR_STOP=1','-c',pre+sql],capture_output=True,text=True)
    out=[l for l in r.stdout.strip().splitlines() if l and l!='SET']
    return r.returncode==0, (out[-1] if out else ''), r.stderr.strip().splitlines()[-1] if r.stderr.strip() else ''
setup=f"""
delete from public.order_items; delete from public.orders; delete from public.products; delete from private.admins; delete from auth.sessions; delete from auth.users;
insert into auth.users values ('{A}','owner@x.com'),('{N}','random@x.com');
insert into private.admins(user_id) values ('{A}');
insert into auth.sessions values ('{S_NEW}','{A}',now() - interval '11 hours'),('{S_OLD}','{A}',now() - interval '13 hours'),('{S_N}','{N}',now());
insert into public.products(id,name,is_published) values ('{P1}','Mustard Sofa',true),('{P2}','Hidden Bed',false);
insert into public.products(id,name,archived_at) values ('{P3}','Old Chair',now());
"""
ok,_,e=run('postgres',{},setup); assert ok,e
ANON=('anon',{'role':'anon'}); USER=('authenticated',{'sub':N,'role':'authenticated','aal':'aal2','session_id':S_N})
ADM1=('authenticated',{'sub':A,'role':'authenticated','aal':'aal1','session_id':S_NEW}); ADM2=('authenticated',{'sub':A,'role':'authenticated','aal':'aal2','session_id':S_NEW})
ADM_OLD=('authenticated',{'sub':A,'role':'authenticated','aal':'aal2','session_id':S_OLD}); ADM_FORGED=('authenticated',{'sub':A,'role':'authenticated','aal':'aal2','session_id':S_N}); ADM_NOSESS=('authenticated',{'sub':A,'role':'authenticated','aal':'aal2'})
SVC=('service_role',{'role':'service_role'})
cust=lambda phone='08031234567': json.dumps({'name':'Ada Obi','phone':phone,'address':'12 Ahmadu Bello Way','city':'Kaduna'})
items=lambda *it: json.dumps([{'product_id':p,'quantity':q} for p,q in it])
po=lambda c,i: f"select order_ref||'|'||length(track_token) from public.place_order('{c}'::jsonb,'{i}'::jsonb)"
T=[
 ('anon reads only live products', ANON, "select count(*) from public.products", 'rows', '1'),
 ('no price or total columns exist at all', ('postgres',{}), "select count(*) from information_schema.columns where table_schema='public' and column_name ~ '(price|total)'", 'rows','0'),
 ('anon cannot read hidden product columns', ANON, "select is_published from public.products", 'deny',None),
 ('anon cannot read hidden columns', ANON, "select is_published from public.products", 'deny',None),
 ('anon cannot read orders', ANON, "select count(*) from public.orders", 'deny',None),
 ('anon cannot read order items', ANON, "select count(*) from public.order_items", 'deny',None),
 ('anon cannot insert order', ANON, "insert into public.orders(customer_name,phone,address,city) values ('x x','08000000000','addr addr','city')", 'deny',None),
 ('anon cannot insert product', ANON, "insert into public.products(name) values ('Hack')", 'deny',None),
 ('anon cannot rename products', ANON, "update public.products set name='Hacked'", 'deny',None),
 ('anon cannot delete product', ANON, "delete from public.products", 'deny',None),
 ('anon cannot add category', ANON, "insert into public.categories(slug,name) values ('x','xx')", 'deny',None),
 ('anon cannot call place_order', ANON, po(cust(),items((P1,1))), 'deny',None),
 ('anon cannot call is_admin', ANON, "select private.is_admin()", 'deny',None),
 ('anon cannot read admins', ANON, "select * from private.admins", 'deny',None),
 ('anon cannot read audit log', ANON, "select * from private.audit_log", 'deny',None),
 ('anon cannot upload photo', ANON, f"insert into storage.objects(bucket_id,name) values ('product-images','products/{P1}/a.webp')", 'deny',None),
 ('anon cannot list photos', ANON, "select count(*) from storage.objects", 'rows','0'),
 ('random user sees no orders', USER, "select count(*) from public.orders", 'rows','0'),
 ('random user cannot add product', USER, "insert into public.products(name) values ('Hack')", 'deny',None),
 ('random user cannot rename products', USER, "with u as (update public.products set name='Hacked' returning 1) select count(*) from u", 'rows','0'),
 ('random user cannot upload photo', USER, f"insert into storage.objects(bucket_id,name) values ('product-images','products/{P1}/a.webp')", 'deny',None),
 ('random user cannot call place_order', USER, po(cust(),items((P1,1))), 'deny',None),
 ('admin without 2FA sees no orders', ADM1, "select count(*) from public.orders", 'rows','0'),
 ('admin without 2FA cannot add product', ADM1, "insert into public.products(name) values ('Sofa')", 'deny',None),
 ('admin without 2FA sees no hidden products', ADM1, "select count(*) from public.products", 'rows','1'),
 ('admin session older than 12h sees no orders', ADM_OLD, "select count(*) from public.orders", 'rows','0'),
 ('admin session older than 12h cannot edit products', ADM_OLD, "with u as (update public.products set name='Hacked' returning 1) select count(*) from u", 'rows','0'),
 ('admin token with someone else\'s session refused', ADM_FORGED, "select count(*) from public.orders", 'rows','0'),
 ('admin token with no session refused', ADM_NOSESS, "insert into public.products(name) values ('Sofa')", 'deny',None),
 ('expired admin cannot read stats', ADM_OLD, "select * from public.admin_stats()", 'deny',None),
 ('random user cannot read stats', USER, "select * from public.admin_stats()", 'deny',None),
 ('anon cannot call admin_status', ANON, "select * from public.admin_status()", 'deny',None),
 ('expired admin status says not admin', ADM_OLD, "select is_admin::text from public.admin_status()", 'rows','false'),
 ('admin status shows expiry', ADM2, "select (is_admin and session_expires_at > now() and session_expires_at < now() + interval '2 hours')::text from public.admin_status()", 'rows','true'),
 # service role creates orders
 ('order: unpublished product rejected', SVC, po(cust(),items((P2,1))), 'deny',None),
 ('order: archived product rejected', SVC, po(cust(),items((P3,1))), 'deny',None),
 ('order: quantity 0 rejected', SVC, po(cust(),items((P1,0))), 'deny',None),
 ('order: quantity 21 rejected', SVC, po(cust(),items((P1,21))), 'deny',None),
 ('order: split duplicates over 20 rejected', SVC, po(cust(),items((P1,15),(P1,15))), 'deny',None),
 ('order: bad product id rejected', SVC, po(cust(),json.dumps([{'product_id':'1 or 1=1','quantity':1}])), 'deny',None),
 ('order: empty cart rejected', SVC, po(cust(),'[]'), 'deny',None),
 ('order: bad phone rejected', SVC, po(cust("<script>"),items((P1,1))), 'deny',None),
 ('order: returns order number and tracking token', SVC, po(cust(),items((P1,2))), 'match','|64'),
 ('order: 2nd from same phone ok', SVC, po(cust(),items((P1,1))), 'ok',None),
 ('order: 3rd from same phone ok', SVC, po(cust(),items((P1,1))), 'ok',None),
 ('order: 4th in an hour blocked', SVC, po(cust(),items((P1,1))), 'deny',None),
 ('order: 2-arg call still works (new phone)', SVC, po(cust('08099990001'),items((P1,1))), 'ok',None),
 ('order: bad ip hash rejected', SVC, f"select order_ref from public.place_order('{cust('08099990002')}'::jsonb,'{items((P1,1))}'::jsonb,'not-a-hash')", 'deny',None),
 *[(f'order: ip order {k+1} ok', SVC, f"select order_ref from public.place_order('{cust('0809999100'+str(k))}'::jsonb,'{items((P1,1))}'::jsonb,'{'a'*64}')", 'ok',None) for k in range(5)],
 ('order: 6th from same connection blocked', SVC, f"select order_ref from public.place_order('{cust('08099991009')}'::jsonb,'{items((P1,1))}'::jsonb,'{'a'*64}')", 'deny',None),
 ('anon cannot call 3-arg place_order', ANON, f"select order_ref from public.place_order('{cust()}'::jsonb,'{items((P1,1))}'::jsonb,'{'b'*64}')", 'deny',None),
 # real admin
 ('admin stats work', ADM2, "select (new_orders + to_deliver >= 0)::text from public.admin_stats()", 'rows','true'),
 ('admin with 2FA sees orders', ADM2, "select count(*) from public.orders", 'rows','9'),
 ('admin sees hidden products', ADM2, "select count(*) from public.products", 'rows','3'),
 ('new orders start as received', ('postgres',{}), "select string_agg(distinct status, ',') from public.orders", 'rows','received'),
 ('order gets a 64-char tracking token', ('postgres',{}), "select bool_and(track_token ~ '^[0-9a-f]{64}$')::text from public.orders", 'rows','true'),
 ('received cannot jump to delivered', ADM2, "update public.orders set status='delivered'", 'deny',None),
 ('admin can approve', ADM2, "with u as (update public.orders set status='approved' where ref in (select ref from public.orders order by created_at limit 8) returning 1) select count(*) from u", 'rows','8'),
 ('admin can cancel a received order', ADM2, "with u as (update public.orders set status='cancelled' where status='received' returning 1) select count(*) from u", 'rows','1'),
 ('cancelled is final', ADM2, "update public.orders set status='approved' where status='cancelled'", 'deny',None),
 ('approved cannot go back to received', ADM2, "update public.orders set status='received' where status='approved'", 'deny',None),
 ('approved cannot be cancelled', ADM2, "update public.orders set status='cancelled' where status='approved'", 'deny',None),
 ('admin can mark delivered', ADM2, "with u as (update public.orders set status='delivered' where ref = (select ref from public.orders where status='approved' order by created_at limit 1) returning 1) select count(*) from u", 'rows','1'),
 ('delivered is final', ADM2, "update public.orders set status='approved' where status='delivered'", 'deny',None),
 ('timestamps recorded', ('postgres',{}), "select (count(*) filter (where status='delivered' and approved_at is not null and delivered_at is not null) = 1)::text from public.orders", 'rows','true'),
 ('admin cannot edit tracking token', ADM2, "update public.orders set track_token=repeat('0',64)", 'deny',None),
 ('anon can track with the right token', ('postgres',{}), "select set_config('t.tok',(select track_token from public.orders where status='delivered' limit 1),false); set role anon; select t.status from public.track_order(current_setting('t.tok')) t", 'rows','delivered'),
 ('anon tracking returns status, no contact details', ('postgres',{}), "select set_config('t.tok',(select track_token from public.orders where status='delivered' limit 1),false); set role anon; select string_agg(k, ',' order by k) from jsonb_object_keys((select to_jsonb(t) from public.track_order(current_setting('t.tok')) t)) k", 'rows','approved_at,cancelled_at,created_at,delivered_at,first_name,items,order_ref,status'),
 ('tracking items carry no prices', ('postgres',{}), "select set_config('t.tok',(select track_token from public.orders where status='delivered' limit 1),false); set role anon; select (items::text !~ 'price|total')::text from public.track_order(current_setting('t.tok'))", 'rows','true'),
 ('anon cannot read orders even with a token', ANON, "select count(*) from public.orders", 'deny',None),
 ('wrong token finds nothing', ANON, f"select count(*) from public.track_order('{'f'*64}')", 'rows','0'),
 ('malformed token finds nothing', ANON, "select count(*) from public.track_order(''' or 1=1 --')", 'rows','0'),
 ('admin cannot rewrite customer details', ADM2, "update public.orders set customer_name='Someone Else'", 'deny',None),
 ('admin cannot use unknown status', ADM2, "update public.orders set status='paid'", 'deny',None),
 ('admin cannot use old status names', ADM2, "update public.orders set status='confirmed'", 'deny',None),
 ('admin cannot delete orders', ADM2, "delete from public.orders", 'deny',None),
 ('admin cannot edit order items', ADM2, "update public.order_items set quantity=1", 'deny',None),
 ('admin cannot set foreign image path', ADM2, "insert into public.products(name,images) values ('Sofa X','{\"https://evil.com/x.png\"}')", 'deny',None),
 ('admin cannot point at another product photos', ADM2, f"insert into public.products(name,images) values ('Sofa X','{{\"products/{P1}/a.webp\"}}')", 'deny',None),
 ('admin can add product with own photo', ADM2, f"insert into public.products(id,name,images) values ('44444444-4444-4444-4444-444444444444','Sofa X','{{\"products/44444444-4444-4444-4444-444444444444/front.webp\"}}') returning 'ok'", 'match','ok'),
 ('admin can rename a product', ADM2, f"with u as (update public.products set name='Mustard Lounge Sofa' where id='{P1}' returning 1) select count(*) from u", 'rows','1'),
 ('admin cannot change created_at', ADM2, "update public.products set created_at=now()", 'deny',None),
 ('admin can upload photo', ADM2, f"insert into storage.objects(bucket_id,name) values ('product-images','products/{P1}/b.webp') returning 'ok'", 'match','ok'),
 ('admin cannot upload outside products/', ADM2, "insert into storage.objects(bucket_id,name) values ('product-images','../site/index.html')", 'deny',None),
 ('admin cannot upload html', ADM2, f"insert into storage.objects(bucket_id,name) values ('product-images','products/{P1}/x.html')", 'deny',None),
 ('old orders keep the name they were ordered under', ('postgres',{}), f"select distinct product_name from public.order_items where product_id='{P1}'", 'rows','Mustard Sofa'),
 ('audit log records changes', ('postgres',{}), "select (count(*)>0)::text from private.audit_log", 'rows','true'),
]
fails=0
for name,(role,cl),sql,exp,val in T:
    ok,out,err=run(role,cl,sql)
    if exp=='deny': good = not ok
    elif exp=='ok': good = ok
    elif exp=='rows': good = ok and out==val
    else: good = ok and out.endswith(val)
    fails+= not good
    print(('PASS' if good else 'FAIL'), name, '' if good else f'-> ok={ok} out={out!r} err={err}')
print(f'\n{len(T)-fails}/{len(T)} passed'); sys.exit(1 if fails else 0)
