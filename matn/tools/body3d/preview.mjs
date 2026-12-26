// أداة فحص للمطوّر: تعرض الملف الناتج من عدة زوايا وتحفظ صورًا في out/ (لا تُستخدم في الموقع).
// الاستعمال: node preview.mjs [male|female] [--groups] [--base=hex]
import http from "node:http";
import { readFileSync, existsSync, mkdirSync } from "node:fs";
import { fileURLToPath } from "node:url";
import path from "node:path";
import { createRequire } from "node:module";

const here = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(here, "../..");
const require = createRequire(path.join(root, "package.json"));
const { chromium } = require("playwright");
const sex = process.argv[2] === "female" ? "female" : "male";
const perGroup = process.argv.includes("--groups");
const outDir = path.join(here, "out");
mkdirSync(outDir, { recursive: true });

const HTML = `<!doctype html><html><body style="margin:0;background:#15171a">
<script type="importmap">{"imports":{"three":"/nm/three/build/three.module.js","three/addons/":"/nm/three/examples/jsm/"}}</script>
<script type="module">
import * as THREE from "three";
import { GLTFLoader } from "three/addons/loaders/GLTFLoader.js";
import { MeshoptDecoder } from "three/addons/libs/meshopt_decoder.module.js";
const W=640,H=1100;
const r=new THREE.WebGLRenderer({antialias:true,preserveDrawingBuffer:true}); r.setSize(W,H); document.body.appendChild(r.domElement);
const scene=new THREE.Scene(); scene.background=new THREE.Color(0x15171a);
scene.add(new THREE.HemisphereLight(0xffffff,0x333340,1.1));
const d=new THREE.DirectionalLight(0xffffff,2.2); scene.add(d);
const cam=new THREE.PerspectiveCamera(28,W/H,0.1,20);
const PAL={chest:0xe6194b,front_delts:0xf58231,side_delts:0xffe119,rear_delts:0xbfef45,biceps:0x3cb44b,triceps:0x42d4f4,forearms:0x4363d8,lats:0x911eb4,upper_back:0xf032e6,traps:0xfabed4,lower_back:0x469990,abs:0xdcbeff,obliques:0x9a6324,glutes:0xfffac8,quads:0x800000,hamstrings:0xaaffc3,adductors:0x808000,abductors:0xffd8b1,calves:0x000075,hip_flexors:0x00ff88,neck:0xff0000,base_bone:0xd9d2c0,base_muscle:0x8d6e63,base_soft:0xc9a48a,base_skin:0xc9a48a};
const loader=new GLTFLoader(); loader.setMeshoptDecoder(MeshoptDecoder);
const gltf=await loader.loadAsync("/models/body-${sex}.glb");
const meshes={}; gltf.scene.traverse(o=>{ if(o.isMesh){ meshes[o.name]=o; o.material=new THREE.MeshStandardMaterial({color:PAL[o.name]??0x888888,roughness:.6,metalness:0}); }});
scene.add(gltf.scene);
window.names=Object.keys(meshes);
window.shot=(az,el,cy,dist,mode,focus)=>{
  for(const [n,m] of Object.entries(meshes)){
    let c=PAL[n]??0x888888;
    if(mode==="mono") c=n.startsWith("base_")?(n==="base_bone"?0xd9d2c0:0x9a7468):0xb5524a;
    if(mode==="focus") c=n===focus?0xffd400:(n.startsWith("base_")?(n==="base_bone"?0xd9d2c0:0x7a6660):0x8a4a44);
    m.material.color.setHex(c);
  }
  const a=az*Math.PI/180,e=el*Math.PI/180;
  cam.position.set(Math.sin(a)*Math.cos(e)*dist,cy+Math.sin(e)*dist,Math.cos(a)*Math.cos(e)*dist); cam.lookAt(0,cy,0);
  d.position.copy(cam.position).add(new THREE.Vector3(1,2,0.5));
  r.render(scene,cam);
};
window.ready=true;
</script></body></html>`;

const server = http.createServer((req, res) => {
  const u = decodeURIComponent(req.url.split("?")[0]);
  if (u === "/") return res.writeHead(200, { "content-type": "text/html" }).end(HTML);
  const f = u.startsWith("/nm/") ? path.join(root, "node_modules", u.slice(4)) : path.join(root, "public", u);
  if (!f.startsWith(root) || !existsSync(f)) return res.writeHead(404).end();
  res.writeHead(200, { "content-type": f.endsWith(".js") ? "text/javascript" : "application/octet-stream" }).end(readFileSync(f));
});
await new Promise((r) => server.listen(0, "127.0.0.1", r));
const port = server.address().port;
const browser = await chromium.launch({ args: ["--use-gl=angle", "--use-angle=swiftshader", "--enable-unsafe-swiftshader", "--ignore-gpu-blocklist"] });
const page = await browser.newPage({ viewport: { width: 640, height: 1100 } });
page.on("console", (m) => m.type() === "error" && console.log("console:", m.text()));
page.on("pageerror", (e) => console.log("pageerror:", e.message));
await page.goto(`http://127.0.0.1:${port}/`);
await page.waitForFunction("window.ready", null, { timeout: 60000 });
const snap = async (name, ...a) => {
  await page.evaluate((a) => window.shot(...a), a);
  await page.screenshot({ path: path.join(outDir, name) });
};
const D = 3.9, CY = 0.83;
if (!perGroup) {
  for (const [n, az] of [["front", 0], ["back", 180], ["side", 90], ["q", 40]]) {
    await snap(`${sex}-${n}-color.png`, az, 5, CY, D, "color");
    await snap(`${sex}-${n}-mono.png`, az, 5, CY, D, "mono");
  }
  await snap(`${sex}-upper-front.png`, 0, 5, 1.3, 1.9, "color");
  await snap(`${sex}-upper-back.png`, 180, 5, 1.3, 1.9, "color");
  await snap(`${sex}-lower-front.png`, 0, 5, 0.5, 2.2, "color");
  await snap(`${sex}-lower-back.png`, 180, 5, 0.5, 2.2, "color");
} else {
  const names = (await page.evaluate("window.names")).filter((n) => !n.startsWith("base_"));
  for (const n of names) for (const [v, az] of [["f", 20], ["b", 200]]) await snap(`${sex}-g-${n}-${v}.png`, az, 5, CY, D, "focus", n);
}
await browser.close();
server.close();
console.log("صور في", outDir);
