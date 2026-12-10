'use strict';

const { add, auth, owner, assertion, reject } = require('./wallet.cjs');
const group = 'Shared favorites';
const anon = 'SET LOCAL ROLE anon;';
const seed = "SELECT public.dining_add_favorite('Cafe');";
const rename = "SELECT public.dining_rename_favorite('Cafe','Tea')";
const remove = "SELECT public.dining_delete_favorite('Cafe')";

add(group, 'anonymous names are normalized, deduplicated and readable with no private columns', `
  ${anon}
  ${assertion("public.dining_add_favorite('  Cafe'||chr(9)||'  Shop ')='Cafe Shop'",'normalized name')}
  ${assertion("public.dining_add_favorite('cafe shop')='Cafe Shop'",'canonical duplicate')}
  ${assertion("(SELECT array_agg(name ORDER BY name) FROM public.dining_shared_favorites)=ARRAY['Cafe Shop']", 'only one visible name')}
  ${reject('SELECT * FROM public.dining_favorite_add_budget','42501')}
  ${reject('SELECT sort_position FROM public.dining_shared_favorites','42501')}
  ${reject("SELECT public.dining_favorite_name('test')",'42501')}
  ${reject("INSERT INTO public.dining_shared_favorites VALUES ('Direct')",'42501')}
  ${reject(rename,'42501')}
  ${reject(remove,'42501')}
  ${owner}
  ${assertion("has_column_privilege('anon','public.dining_shared_favorites','name','SELECT') AND NOT has_column_privilege('authenticated','public.dining_shared_favorites','sort_position','SELECT')",'legacy clients can read only the name column')}
  ${assertion('(SELECT used FROM public.dining_favorite_add_budget)=1','duplicate costs no quota')}
`);

add(group, 'invalid names and rate limit leave only bounded valid entries', `
  ${anon}
  ${reject("SELECT public.dining_add_favorite('   ')",'22023','DINING_FAVORITE_INVALID_NAME')}
  ${reject("SELECT public.dining_add_favorite(repeat('x',81))",'22023','DINING_FAVORITE_INVALID_NAME')}
  ${reject("SELECT public.dining_add_favorite(NULL)",'22023','DINING_FAVORITE_INVALID_NAME')}
  SELECT public.dining_add_favorite('Place '||n) FROM generate_series(1,10) AS n;
  ${reject("SELECT public.dining_add_favorite('Rate limited')",'P0001','DINING_FAVORITE_RATE_LIMIT')}
  ${assertion("public.dining_add_favorite('place 1')='Place 1'",'duplicate remains idempotent when rate limited')}
  ${owner}
  UPDATE public.dining_favorite_add_budget SET window_start=clock_timestamp()-interval '2 minutes';
  ${anon}
  ${assertion("public.dining_add_favorite('Window renewed')='Window renewed'",'next window permits additions')}
`);

add(group, 'total storage budget rejects new names without losing existing names', `
  INSERT INTO public.dining_shared_favorites(name,sort_position) SELECT 'Place '||n,n FROM generate_series(1,250) AS n;
  ${anon}
  ${reject("SELECT public.dining_add_favorite('Too many')",'P0001','DINING_FAVORITE_LIST_FULL')}
  ${assertion("(SELECT count(name) FROM public.dining_shared_favorites)=250",'existing names remain readable')}
`);

for(const [label,claim] of [
  ['nonmember',"SET LOCAL request.jwt.claim.sub='00000000-0000-4000-8000-000000000002';"],
  ['anonymous session',"SET LOCAL request.jwt.claim.is_anonymous='true';"],
  ['missing claims',"SET LOCAL request.jwt.claim.role=''; SET LOCAL request.jwt.claim.sub='';"],
]){
  add(group, label+' cannot change shared names', `
    ${seed}
    ${auth} ${claim}
    ${reject(rename,'42501','DINING_FAVORITE_MEMBER_REQUIRED')}
    ${reject(remove,'42501','DINING_FAVORITE_MEMBER_REQUIRED')}
    ${reject("SELECT public.dining_move_favorite('Cafe',1,'1')",'42501','DINING_FAVORITE_MEMBER_REQUIRED')}
    ${assertion("public.dining_add_favorite('Public')='Public'",'public add remains available')}
    ${assertion("EXISTS(SELECT name FROM public.dining_shared_favorites WHERE name='Cafe')",'original preserved')}
  `);
}

add(group, 'shared login can rename and delete using RPC, with collisions and no direct writes', `
  ${seed}
  SELECT public.dining_add_favorite('Tea');
  ${auth}
  ${reject(rename,'23505','DINING_FAVORITE_DUPLICATE')}
  ${reject("UPDATE public.dining_shared_favorites SET name='Direct'","42501")}
  ${reject('DELETE FROM public.dining_shared_favorites','42501')}
  ${assertion("public.dining_rename_favorite('Cafe','Coffee')='Coffee'",'member rename')}
  ${assertion("public.dining_delete_favorite('Coffee')",'member delete')}
  ${assertion("(SELECT array_agg(name ORDER BY name) FROM public.dining_shared_favorites)=ARRAY['Tea']", 'remaining name')}
`);

add(group, 'shared order appends additions, preserves renames and rejects stale or out-of-bounds moves', `
  ${anon}
  SELECT public.dining_add_favorite('Zulu'), public.dining_add_favorite('Alpha'), public.dining_add_favorite('Beta');
  ${assertion("public.dining_list_favorites() = '{\"names\":[\"Zulu\",\"Alpha\",\"Beta\"],\"revision\":\"3\"}'::jsonb",'append order and string revision')}
  ${reject("SELECT public.dining_move_favorite('Alpha',-1,'3')",'42501')}
  ${auth}
  ${reject("SELECT public.dining_move_favorite('Zulu',-1,'3')",'22023','DINING_FAVORITE_BOUNDARY')}
  ${reject("SELECT public.dining_move_favorite('Beta',1,'3')",'22023','DINING_FAVORITE_BOUNDARY')}
  ${reject("SELECT public.dining_move_favorite('Beta',0,'3')",'22023','DINING_FAVORITE_DIRECTION')}
  ${assertion("public.dining_move_favorite('Alpha',-1,'3')",'adjacent swap')}
  ${reject("SELECT public.dining_move_favorite('Zulu',1,'3')",'40001','DINING_FAVORITE_STALE')}
  ${assertion("public.dining_rename_favorite('Alpha','Renamed')='Renamed'",'rename existing position')}
  ${assertion("public.dining_delete_favorite('Zulu')",'delete only one name')}
  ${assertion("public.dining_move_favorite('Renamed',1,'6')",'swap across deleted slot')}
  ${anon}
  ${assertion("public.dining_add_favorite('beta')='Beta'",'duplicate does not append or revise')}
  ${assertion("public.dining_list_favorites() = '{\"names\":[\"Beta\",\"Renamed\"],\"revision\":\"7\"}'::jsonb",'only successful changes affect the order and revision')}
`);
