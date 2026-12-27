// Run from frontend. The isolated staging folder contains no .env or Git metadata.
import { build, loadEnv } from 'vite';
import { readFileSync, writeFileSync, mkdirSync, cpSync, mkdtempSync, renameSync } from 'node:fs';
import { randomBytes } from 'node:crypto';
import { join } from 'node:path';
import { tmpdir } from 'node:os';

const env=loadEnv('production',process.cwd(),'VITE_');
const url=env.VITE_SUPABASE_URL;
const key=env.VITE_SUPABASE_PUBLISHABLE_KEY;
const roster=JSON.parse(readFileSync('scripts/guizo/roster.local','utf8'));
if(!/^https:\/\/[a-z]+\.supabase\.co$/.test(url)||!key||new Set(roster).size!==4||roster.some(k=>!/^[a-f0-9]{64}$/.test(k)))throw Error('Invalid pilot configuration');
const stage=mkdtempSync(join(tmpdir(),'pwri-guizo-'));
console.log('STAGE',stage);
const publicDir=join(stage,'public');
Object.assign(process.env,{E2E_ROOT_BASE:'1',PWRI_LOCAL_PILOT:'1',VITE_GUIZO_PILOT:'1', VITE_SENTRY_DSN:'',VITE_VAPID_PUBLIC_KEY:''});
await build({
  build:{outDir:publicDir,manifest:true},
  logLevel:'error',
  plugins:[{name:'guizo-pilot',transformIndexHtml:{order:'pre',handler:html=>html.replace('/src/main.tsx','/scripts/guizo/start.js')}}]
});
const manifest=JSON.parse(readFileSync(join(publicDir,'.vite/manifest.json'),'utf8'));
const main=manifest[manifest['index.html'].dynamicImports[0]];
const entry=main?.file;
if(!entry?.startsWith('assets/main-')||!main.isDynamicEntry)throw Error('Missing private app entry');
const api=join(stage,'api');
mkdirSync(api);
const priv=join(stage,'private');
mkdirSync(priv);
renameSync(join(publicDir,entry),join(priv,'entry.js'));
for(const name of ['sw.js','manifest.webmanifest','sw-push.js','.vite']){
  renameSync(join(publicDir,name),join(priv,name));
}
cpSync('scripts/guizo/access.mjs',join(api,'access.mjs'));
const config={url,key,roster,entry:'/'+entry,secret:randomBytes(32).toString('hex'),enabled:process.argv.includes('--schedule')};
writeFileSync(join(priv,'config.json'),JSON.stringify(config));
const vercel={
 framework:null,installCommand:'',buildCommand:'',outputDirectory:'public',
 functions:{'api/access.mjs':{includeFiles:'private/**'}},
 headers:[{source:'/(.*)',headers:[{key:'X-Robots-Tag',value:'noindex, nofollow'},{key:'X-Frame-Options',value:'DENY'},{key:'Cache-Control',value:'private, no-store'}]}],
 rewrites:[{source:'/'+entry,destination:'/api/access?entry=1'},{source:'/((?!api/|assets/).*)',destination:'/index.html'}]
};
writeFileSync(join(stage,'vercel.json'),JSON.stringify(vercel));
writeFileSync(join(stage,'.vercelignore'),'private/.vite\nprivate/sw*\nprivate/manifest.webmanifest\n');
console.log('Private entry',entry,'Scheduled',config.enabled);
