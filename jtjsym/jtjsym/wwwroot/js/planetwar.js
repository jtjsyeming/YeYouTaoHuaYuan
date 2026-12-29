// 星球争夺战 · 核心客户端模拟（H-032-2 / H-032-3；D-133 技术定性）
// 底本：Temp/planet-war-demo.html（用户已验收"可以用"），规则 R1~R14 与《81》《82》《83》一致；R15（H-033，《87》）AI 战略升级。
// D-137 / R16（《88》，C-145）：攻城改接触驻停（派兵落点为表面接触点，不再环绕重算），全等级星球自转（光照层不随转）。
// D-138 / D-139（《90》，C-146）：生产韧性（软/硬上限两级 + acc 不空耗），回血改接触驻停每秒 1 滴（heal 态）。
// R17 / R18 / D-140 / D-141（《91》，C-147）：中立争夺血条制、无限生产与轨道环外扩（互撞网格化）、AI 解冻、喂经验驻停逐秒连续化。
// D-142（《101》，C-154）：驻停轨道环动态重排（ring/slot 恒按 garrison 下标推导，缩减自动回收、dock 槽位角归位、半径滑动收敛）。
// D-143（《103》，C-155）：驻停环周长容量化（RING_OFFSET=10 / RING_GAP=12 / ORB_STEP=13，第一环视觉铺满后外扩、环距清晰可分）。
// D-145（《105》，C-156；吸收《104》/D-144）：环首锚定 + 归位 8/s（派兵后 ≤0.4s 摊匀）+ 飞行体半透明短尾视觉剥离。
// 纯客户端实时模拟：60fps swarm + Canvas 渲染 + Pointer 交互，不新增服务端服务、v1 无持久化。
// 生命周期对齐 gamekeyboard.js（register/unregister）与 D-46 教训：切页暂停 rAF、dispose 彻底解绑。

// ───────────── 可调参数集中区（对应规则号） ─────────────
const MAX_HP       = 50;                                    // R1 星球默认血量
const LEVEL_R      = { 1: 22, 2: 28, 3: 35, 4: 43 };        // R13 等级 → 半径
const ORB_R        = { normal: 4, strong: 7 };              // R2/L4 强力体更大
const ORB_SPEED    = { normal: 12, strong: 7.5 };           // R2 强力体更慢更硬
const EXP_PER_LVL  = 50;                                    // R13 每级所需经验（满血喂体 +1）
const ORB_ICD      = 0.35;                                  // R4 能量体受击冷却（秒）
const MAX_ORBS     = 1000;                                  // R18 全场硬上限（纯失控护栏，正常对局不可达；互撞已网格化）
const ACC_HOLD_MAX = 5;                                     // R18 生产累加器上限（仅全场硬上限触顶时保留待产名额，空位释放不爆量）
const CONTEST_WIN  = 50;                                    // R17 中立星球争夺血条占领阈值（每消耗 1 体 +1 格）
const AI_MIN_GARR  = 8;                                     // R7 / R15-3 进攻波次的最低守军盈余（与储备线双重约束）
const AI_SEND      = 0.65;                                  // R7 AI 每次派出守军比例
const INIT_GARR    = 8;                                     // R1 开局有主星球初始守军
const WORLD_W      = 1600, WORLD_H = 1000;                  // R1 固定世界坐标（指针按包围盒缩放）
const STRONG_HP    = 5;                                     // R2 强力体血量
// R15（H-033）AI 战略参数：威胁感知 / 防御回援 / 修血升级 / 主动进攻打分
const AI_THREAT_RADIUS   = 220;   // R15-1 游荡体威胁半径
const AI_DEFENSE_HOLD    = 6;     // R15-2 受威胁星球最低留守
const AI_REINFORCE_MIN   = 10;    // R15-2 援军出发星球的守军盈余线
const AI_UPGRADE_RESERVE = 52;    // R15-3 升级储备线（≥EXP_PER_LVL+2）
const AI_ATTACK_MARGIN   = 1.4;   // R15-4 进攻玩家所需攻防比
const ROT_SPEED          = 0.15;  // R16 星球自转角速度（rad/s，约 42s/周，奇偶方向交替）
const RING_OFFSET  = 10;   // D-143：第一环离星面距离（原 8；体与血环留出净空）
const RING_GAP     = 12;   // D-143：相邻环间距（原 9；> normal 直径 8，两环肉眼可分）
const ORB_STEP     = 13;   // D-143：环上体心步距 = normal 直径 8 + 净间隙 5

// D-143：第 ring 环半径与容量（按周长动态计算，星球越大装得越多）
function ringR(p, ring)   { return p.r + RING_OFFSET + ring * RING_GAP; }
function ringCap(p, ring) { return Math.max(1, Math.floor(Math.PI * 2 * ringR(p, ring) / ORB_STEP)); }

const COLORS = {
  player:  { main: '#4ade80', glow: 'rgba(74,222,128,.5)',  dark: '#0b331e' },
  red:     { main: '#f87171', glow: 'rgba(248,113,113,.5)', dark: '#3d1212' },
  blue:    { main: '#60a5fa', glow: 'rgba(96,165,250,.5)',  dark: '#12294d' },
  neutral: { main: '#8b95a6', glow: 'rgba(139,149,166,.3)', dark: '#232a36' },
};
const LEVEL_TXT = { 1: 'I', 2: 'II', 3: 'III', 4: 'IV' };

// R1 田字九宫：上排 红敌 / 玩家 / 蓝敌（玩家居中），初始全部 1 级
const PLANET_DEFS = [
  [200, 100, 1, 'red',    INIT_GARR], [800, 100, 1, 'player', INIT_GARR], [1400, 100, 1, 'blue',  INIT_GARR],
  [200, 500, 1, null, 0],             [800, 500, 1, null, 0],             [1400, 500, 1, null, 0],
  [200, 900, 1, null, 0],             [800, 900, 1, null, 0],             [1400, 900, 1, null, 0],
];

// ───────────── R14 皮肤池公共工具（与《82》预览页同源算法） ─────────────
function sr(seed){ let s = seed * 7919 + 17; return () => { s = (s * 9301 + 49297) % 233280; return s / 233280; }; }
function shade(hex, amt){
  const n = parseInt(hex.slice(1), 16);
  const f = v => Math.max(0, Math.min(255, Math.round(v + amt)));
  return `rgb(${f(n >> 16)},${f((n >> 8) & 255)},${f(n & 255)})`;
}
// R16-2：受光渐变与晨昏线在恒等变换下绘制，光源朝向不随星球自转（clip 已在设备空间生效，不受 CTM 复位影响）
function sphereBase(ctx, x, y, r, base){
  ctx.save(); ctx.setTransform(1, 0, 0, 1, 0, 0);
  const g = ctx.createRadialGradient(x - r * 0.45, y - r * 0.45, r * 0.1, x, y, r * 1.35);
  g.addColorStop(0, shade(base, 70)); g.addColorStop(0.45, base); g.addColorStop(1, shade(base, -60));
  ctx.fillStyle = g; ctx.fillRect(x - r, y - r, r * 2, r * 2);
  ctx.restore();
}
function terminator(ctx, x, y, r){
  ctx.save(); ctx.setTransform(1, 0, 0, 1, 0, 0);
  const sg = ctx.createRadialGradient(x - r * 0.5, y - r * 0.4, r * 0.4, x, y, r * 1.25);
  sg.addColorStop(0, 'rgba(0,0,0,0)'); sg.addColorStop(0.72, 'rgba(0,0,0,0)'); sg.addColorStop(1, 'rgba(4,8,20,.62)');
  ctx.fillStyle = sg; ctx.fillRect(x - r, y - r, r * 2, r * 2);
  ctx.restore();
}
function rim(ctx, x, y, r){
  ctx.strokeStyle = 'rgba(255,255,255,.28)'; ctx.lineWidth = 1.5;
  ctx.beginPath(); ctx.arc(x, y, r - 1, 0, Math.PI * 2); ctx.stroke();
}
function glow(ctx, x, y, r, color, blur){
  ctx.save(); ctx.shadowColor = color; ctx.shadowBlur = blur; ctx.fillStyle = 'rgba(0,0,0,1)';
  ctx.beginPath(); ctx.arc(x, y, r, 0, Math.PI * 2); ctx.fill(); ctx.restore();
}
function withClip(ctx, x, y, r, fn){
  ctx.save(); ctx.beginPath(); ctx.arc(x, y, r, 0, Math.PI * 2); ctx.clip(); fn(); ctx.restore();
}

// R14 10 款定稿皮肤（皮肤池大小 10；定款时机 = 首次升到 L4 的瞬间；跟随本体，易主/转中立不换肤）
const SKINS = [
{ name:'① 熔岩星', desc:'暗色玄武岩壳 + 发光岩浆裂纹 + 余烬火星，橙红大气辉光', base:'#3a1c12', glow:'#ff7a33', bl:24,
  draw(ctx,x,y,r,R){
    withClip(ctx,x,y,r,()=>{
      sphereBase(ctx,x,y,r,'#2a1210');
      ctx.lineWidth=Math.max(1.5,r*0.05);
      for(let i=0;i<7;i++){
        let px=x-r+(R()*2)*r*2, py=y-r+(R())*r*1.6;
        ctx.strokeStyle=`rgba(255,${90+R()*70|0},30,${0.55+R()*0.3})`;
        ctx.beginPath(); ctx.moveTo(px,py);
        for(let k=0;k<5;k++){ px+=(R()-0.5)*r*0.8; py+=(R()-0.3)*r*0.5; ctx.lineTo(px,py); }
        ctx.stroke();
      }
      for(let i=0;i<24;i++){
        ctx.fillStyle=`rgba(255,${120+R()*90|0},40,${0.4+R()*0.5})`;
        ctx.beginPath(); ctx.arc(x-r+R()*2*r, y-r+R()*2*r, 1+R()*1.8, 0, Math.PI*2); ctx.fill();
      }
      terminator(ctx,x,y,r);
    }); rim(ctx,x,y,r);
  }},
{ name:'② 冰川星', desc:'极地冰盖 + 冰裂缝纹 + 寒光大气，表面覆蓝白渐变', base:'#9cc8e8', glow:'#7fd4ff', bl:22,
  draw(ctx,x,y,r,R){
    withClip(ctx,x,y,r,()=>{
      sphereBase(ctx,x,y,r,'#a9d4ee');
      ctx.fillStyle='rgba(255,255,255,.85)';
      ctx.beginPath(); ctx.ellipse(x,y-r*0.78,r*0.85,r*0.34,0,0,Math.PI*2); ctx.fill();
      ctx.beginPath(); ctx.ellipse(x,y+r*0.82,r*0.7,r*0.28,0,0,Math.PI*2); ctx.fill();
      ctx.strokeStyle='rgba(60,130,190,.5)'; ctx.lineWidth=1.2;
      for(let i=0;i<6;i++){
        let px=x-r+R()*2*r, py=y-r*0.5+R()*r;
        ctx.beginPath(); ctx.moveTo(px,py);
        for(let k=0;k<4;k++){ px+=(R()-0.5)*r*0.7; py+=(R()-0.5)*r*0.35; ctx.lineTo(px,py); }
        ctx.stroke();
      }
      terminator(ctx,x,y,r);
    }); rim(ctx,x,y,r);
  }},
{ name:'③ 气态巨星', desc:'木星式浓密条纹云带 + 风暴大红斑，暖棕金配色', base:'#c8a06a', glow:'#ffcf8a', bl:24,
  draw(ctx,x,y,r,R){
    withClip(ctx,x,y,r,()=>{
      sphereBase(ctx,x,y,r,'#b98f5c');
      let py=y-r;
      while(py<y+r){
        const bh=r*(0.10+R()*0.14);
        ctx.fillStyle=R()>0.5?`rgba(255,235,200,${0.10+R()*0.18})`:`rgba(90,55,25,${0.12+R()*0.18})`;
        ctx.beginPath(); ctx.ellipse(x,py,r*1.05,bh,0,0,Math.PI*2); ctx.fill();
        py+=bh*0.9;
      }
      const sx=x+r*0.3, sy=y+r*0.18;
      ctx.fillStyle='rgba(200,70,45,.75)';
      ctx.beginPath(); ctx.ellipse(sx,sy,r*0.22,r*0.13,-0.3,0,Math.PI*2); ctx.fill();
      ctx.strokeStyle='rgba(255,200,160,.5)'; ctx.lineWidth=1.5;
      ctx.beginPath(); ctx.ellipse(sx,sy,r*0.28,r*0.18,-0.3,0,Math.PI*2); ctx.stroke();
      terminator(ctx,x,y,r);
    }); rim(ctx,x,y,r);
  }},
{ name:'④ 翡翠生态星', desc:'海洋 + 绿色大陆板块 + 流动云系，宜居星球观感', base:'#3f8f5a', glow:'#7dffb0', bl:22,
  draw(ctx,x,y,r,R){
    withClip(ctx,x,y,r,()=>{
      sphereBase(ctx,x,y,r,'#2b6ca3');
      for(let i=0;i<5;i++){
        ctx.fillStyle=`rgba(${60+R()*40|0},${150+R()*50|0},80,.92)`;
        const cx0=x-r+R()*2*r, cy0=y-r+R()*2*r;
        ctx.beginPath(); ctx.ellipse(cx0,cy0,r*(0.22+R()*0.2),r*(0.15+R()*0.15),R()*3,0,Math.PI*2); ctx.fill();
        ctx.beginPath(); ctx.ellipse(cx0+r*0.16,cy0+r*0.1,r*0.12,r*0.1,R()*3,0,Math.PI*2); ctx.fill();
      }
      for(let i=0;i<9;i++){
        ctx.fillStyle=`rgba(255,255,255,${0.22+R()*0.25})`;
        ctx.beginPath(); ctx.ellipse(x-r+R()*2*r, y-r+R()*2*r, r*(0.16+R()*0.14), r*0.05, R()*3, 0, Math.PI*2); ctx.fill();
      }
      terminator(ctx,x,y,r);
    }); rim(ctx,x,y,r);
  }},
{ name:'⑤ 荒漠星', desc:'沙丘弧线 + 陨击坑群，土黄锈红配色', base:'#c9a35f', glow:'#ffd9a0', bl:20,
  draw(ctx,x,y,r,R){
    withClip(ctx,x,y,r,()=>{
      sphereBase(ctx,x,y,r,'#b58e4e');
      ctx.strokeStyle='rgba(120,80,35,.4)'; ctx.lineWidth=1.5;
      for(let i=0;i<8;i++){
        const dy=y-r+R()*2*r;
        ctx.beginPath(); ctx.arc(x+r*(R()-0.5),dy,r*(0.2+R()*0.3),Math.PI*1.1,Math.PI*1.9); ctx.stroke();
      }
      for(let i=0;i<7;i++){
        const cx0=x-r+R()*2*r, cy0=y-r+R()*2*r, cr=r*(0.06+R()*0.1);
        ctx.fillStyle='rgba(80,50,20,.4)';
        ctx.beginPath(); ctx.arc(cx0,cy0,cr,0,Math.PI*2); ctx.fill();
        ctx.fillStyle='rgba(230,200,150,.35)';
        ctx.beginPath(); ctx.arc(cx0-cr*0.25,cy0-cr*0.25,cr*0.8,0,Math.PI*2); ctx.fill();
      }
      terminator(ctx,x,y,r);
    }); rim(ctx,x,y,r);
  }},
{ name:'⑥ 机械星', desc:'金属壳 + 霓虹电路走线 + 发光节点，赛博改造星球', base:'#5a6a7e', glow:'#54e0ff', bl:22,
  draw(ctx,x,y,r,R){
    withClip(ctx,x,y,r,()=>{
      sphereBase(ctx,x,y,r,'#46525f');
      ctx.strokeStyle='rgba(84,224,255,.55)'; ctx.lineWidth=1.4;
      for(let i=0;i<7;i++){
        let px=x-r+R()*2*r, py=y-r+R()*2*r;
        ctx.beginPath(); ctx.moveTo(px,py);
        for(let k=0;k<4;k++){ if(R()>0.5) px+=(R()-0.5)*r*0.9; else py+=(R()-0.5)*r*0.7; ctx.lineTo(px,py); }
        ctx.stroke();
        ctx.fillStyle='rgba(140,240,255,.9)';
        ctx.beginPath(); ctx.arc(px,py,1.6+r*0.03,0,Math.PI*2); ctx.fill();
      }
      ctx.strokeStyle='rgba(255,255,255,.12)'; ctx.lineWidth=1;
      for(let i=1;i<4;i++){ ctx.beginPath(); ctx.ellipse(x,y,r*(i/4),r,0,0,Math.PI*2); ctx.stroke();
        ctx.beginPath(); ctx.ellipse(x,y,r,r*(i/4),0,0,Math.PI*2); ctx.stroke(); }
      terminator(ctx,x,y,r);
    }); rim(ctx,x,y,r);
  }},
{ name:'⑦ 虚空星', desc:'漩涡星云吞噬球体，紫黑配色 + 内嵌星点，稀有款', base:'#3b1d5e', glow:'#b26bff', bl:26,
  draw(ctx,x,y,r,R){
    withClip(ctx,x,y,r,()=>{
      sphereBase(ctx,x,y,r,'#241038');
      for(let s=0;s<3;s++){
        ctx.strokeStyle=`rgba(${150+R()*60|0},90,255,${0.35+R()*0.25})`;
        ctx.lineWidth=1.6+r*0.03;
        ctx.beginPath();
        for(let a=0;a<Math.PI*3.2;a+=0.15){
          const rr=r*0.08+a/(Math.PI*3.2)*r*0.85;
          const px=x+Math.cos(a+s*2.1)*rr, py=y+Math.sin(a+s*2.1)*rr;
          a===0?ctx.moveTo(px,py):ctx.lineTo(px,py);
        }
        ctx.stroke();
      }
      for(let i=0;i<20;i++){ ctx.fillStyle=`rgba(255,255,255,${0.3+R()*0.6})`;
        ctx.beginPath(); ctx.arc(x-r+R()*2*r,y-r+R()*2*r,0.6+R()*1.1,0,Math.PI*2); ctx.fill(); }
      terminator(ctx,x,y,r);
    }); rim(ctx,x,y,r);
  }},
{ name:'⑧ 深海星', desc:'全球大洋 + 洋流波纹 + 零星环礁，蔚蓝深邃', base:'#1e5f9e', glow:'#5fc4ff', bl:22,
  draw(ctx,x,y,r,R){
    withClip(ctx,x,y,r,()=>{
      sphereBase(ctx,x,y,r,'#14498a');
      ctx.strokeStyle='rgba(140,220,255,.4)';
      for(let i=0;i<9;i++){
        const wy=y-r+R()*2*r;
        ctx.lineWidth=1+R()*1.2;
        ctx.beginPath();
        for(let px=-r;px<=r;px+=4){
          const py=wy+Math.sin(px/r*3+i*2)*r*0.05;
          px===-r?ctx.moveTo(x+px,py):ctx.lineTo(x+px,py);
        }
        ctx.stroke();
      }
      for(let i=0;i<4;i++){ ctx.fillStyle='rgba(90,200,140,.8)';
        ctx.beginPath(); ctx.arc(x-r+R()*2*r,y-r+R()*2*r,2+R()*3,0,Math.PI*2); ctx.fill(); }
      terminator(ctx,x,y,r);
    }); rim(ctx,x,y,r);
  }},
{ name:'⑨ 晶体星', desc:'多面晶体切面 + 高光闪烁，青蓝宝石质感', base:'#57c8c2', glow:'#8ffcf4', bl:22,
  draw(ctx,x,y,r,R){
    withClip(ctx,x,y,r,()=>{
      sphereBase(ctx,x,y,r,'#3aa8a4');
      for(let i=0;i<12;i++){
        const a1=R()*Math.PI*2, a2=a1+0.5+R()*0.9;
        ctx.fillStyle=`rgba(255,255,255,${0.08+R()*0.16})`;
        ctx.beginPath(); ctx.moveTo(x,y);
        ctx.lineTo(x+Math.cos(a1)*r,y+Math.sin(a1)*r);
        ctx.lineTo(x+Math.cos(a2)*r,y+Math.sin(a2)*r);
        ctx.fill();
        ctx.strokeStyle='rgba(220,255,252,.35)'; ctx.lineWidth=0.8; ctx.stroke();
      }
      for(let i=0;i<5;i++){
        ctx.fillStyle='rgba(255,255,255,.9)';
        ctx.beginPath(); ctx.arc(x-r+R()*2*r,y-r+R()*2*r,1+R()*1.6,0,Math.PI*2); ctx.fill();
      }
      terminator(ctx,x,y,r);
    }); rim(ctx,x,y,r);
  }},
{ name:'⑩ 恒星核', desc:'燃烧恒星表面 + 日冕射线 + 耀斑，最强形态发光体', base:'#ffb23e', glow:'#ff9d2e', bl:34,
  draw(ctx,x,y,r,R){
    withClip(ctx,x,y,r,()=>{
      const g=ctx.createRadialGradient(x-r*0.3,y-r*0.3,r*0.1,x,y,r*1.2);
      g.addColorStop(0,'#fff3c0'); g.addColorStop(0.5,'#ffb23e'); g.addColorStop(1,'#d1510e');
      ctx.fillStyle=g; ctx.fillRect(x-r,y-r,r*2,r*2);
      ctx.strokeStyle='rgba(255,120,20,.5)';
      for(let i=0;i<14;i++){ ctx.lineWidth=1+R()*1.5;
        ctx.beginPath(); ctx.arc(x-r+R()*2*r,y-r+R()*2*r,r*(0.04+R()*0.06),0,Math.PI*2); ctx.stroke(); }
      ctx.fillStyle='rgba(255,60,10,.55)';
      ctx.beginPath(); ctx.ellipse(x-r*0.2,y+r*0.25,r*0.3,r*0.08,-0.4,0,Math.PI*2); ctx.fill();
      ctx.fillStyle='rgba(255,255,220,.5)';
      ctx.beginPath(); ctx.ellipse(x+r*0.3,y-r*0.3,r*0.14,r*0.07,0.6,0,Math.PI*2); ctx.fill();
      terminator(ctx,x,y,r);
    }); rim(ctx,x,y,r);
  }},
];

// 每 canvas 一个独立实例，避免跨页状态串扰；dispose 时从表中删除
const INSTANCES = new Map();

/** H-032-2：绑定 canvas 并启动主循环；hooks.dotNetRef 用于胜负回调（对齐 gamekeyboard.js 的 DotNetObjectReference 惯例）。 */
export function init(canvas, hooks = {}) {
  if (!canvas) throw new Error('planetwar.init: canvas is required');
  const prev = INSTANCES.get(canvas);
  if (prev) dispose(canvas);                 // 幂等：同一 canvas 重复 init 先拆旧监听与 rAF

  const ctx = canvas.getContext('2d');
  const g = {
    canvas, ctx, W: canvas.width || WORLD_W, H: canvas.height || WORLD_H,
    hooks, planets: [], orbs: [], stars: [], selected: new Set(),
    winner: null, elapsed: 0, uid: 1, aiT: { red: 2.0, blue: 3.2 }, drag: null,
    rafId: null, last: performance.now(), disposed: false, hudAt: -1,
    lastDead: [],                              // D-134：最近一次死亡回收快照（供 FT-111 核对 0 血终端态）
    prodCount: 0,                              // D-138：实际成功产出总数（供 FT-117 核对全场不停摆）
  };

  function reset() {
    g.planets = PLANET_DEFS.map(([x, y, lv, owner, g0], i) => ({
      id: i, x, y, level: lv, r: LEVEL_R[lv], owner,
      hp: MAX_HP, maxHp: MAX_HP, exp: 0,
      acc: 0, accS: 0, lastHitBy: null, garrison: [],
      contest: owner ? null : { player: 0, red: 0, blue: 0 },  // R17：仅中立星有争夺血条
      skin: -1,                              // R14：-1 = 未定款，首次升到 L4 时随机定款
      rot: sr(i * 31 + 5)() * Math.PI * 2,   // R16-1：按 id 种子的初始相位（确定性可复现）
      rotV: (i % 2 ? -1 : 1) * ROT_SPEED,    // R16-1：奇偶方向交替、匀速自转
    }));
    g.orbs = []; g.selected.clear(); g.winner = null; g.elapsed = 0; g.drag = null; g.prodCount = 0;
    g.aiT = { red: 2.0 + Math.random(), blue: 3.2 + Math.random() };
    for (const p of g.planets) for (let i = 0; i < (p.owner ? INIT_GARR : 0); i++) spawnOrb(p, false);
    g.stars = Array.from({ length: 220 }, () => ({
      x: Math.random() * g.W, y: Math.random() * g.H,
      s: Math.random() * 1.6 + 0.4, a: Math.random() * 0.5 + 0.15,
    }));
    g.hudAt = -1;
    updateHud();
  }

  // D-143：驻停环周长容量化，新体初值先置 0，push 后按 reSlotGarrison 结果定位
  function spawnOrb(p, strong) {
    if (g.orbs.length >= MAX_ORBS) return;
    const o = {
      id: g.uid++, faction: p.owner,
      x: 0, y: 0,
      hp: strong ? STRONG_HP : 1, strong: !!strong,
      r: strong ? ORB_R.strong : ORB_R.normal,
      speed: strong ? ORB_SPEED.strong : ORB_SPEED.normal,
      mode: 'garrison', planet: p, ring: 0, angle: 0, slotA: 0, icd: 0, tx: 0, ty: 0,
      orbitR: 0,                             // D-142：平滑半径收敛的当前值（新体首帧即目标半径）
      drainAcc: 0,                           // R5 / D-134：攻城离散滴血累加器（攒满 1s 扣整 1 滴）
      healAcc: 0,                            // D-139 / D-141：回血/喂经验驻停离散累加器（攒满 1s 体 -1）
    };
    // D-145：新体落当前环最大空档中点，避免批量建体时按历史 n 末槽错位扎堆
    let a = 0;
    const cur = p.garrison.filter(x => x.ring === 0).map(x => x.angle).sort((x, y) => x - y);
    if (cur.length) {
      let best = -1;
      for (let i = 0; i < cur.length; i++) {
        const gap = i === cur.length - 1 ? cur[0] + Math.PI * 2 - cur[i] : cur[i + 1] - cur[i];
        if (gap > best) { best = gap; a = i === cur.length - 1 ? cur[i] + gap / 2 : (cur[i] + cur[i + 1]) / 2; }
      }
    }
    p.garrison.push(o); g.orbs.push(o);
    reSlotGarrison(p);                       // D-142：入环重排（①/8）；o.slotA 为目标槽位，o.angle 由 8/s 平滑归位
    o.angle = a;
    o.orbitR = ringR(p, o.ring);
    o.x = p.x + Math.cos(a) * o.orbitR; o.y = p.y + Math.sin(a) * o.orbitR;
  }

  function dock(o, p) {
    o.mode = 'garrison'; o.planet = p;
    o.angle = Math.atan2(o.y - p.y, o.x - p.x);
    o.orbitR = Math.hypot(o.x - p.x, o.y - p.y);           // D-142：从接触点半径平滑滑入轨道半径
    p.garrison.push(o);
    reSlotGarrison(p);                       // D-142：入环重排（②/8）
  }

  // D-145：驻停环容量化重排 + 环首锚定 —— 按周长容量切环，环内按当前实际体数均分、锚定环首相位
  function reSlotGarrison(p) {
    let i = 0, ring = 0;
    const head = p.garrison[0] ? p.garrison[0].angle : 0;   // D-145：以环首体当前真实角为相位锚
    while (i < p.garrison.length) {
      const cap = ringCap(p, ring);                         // D-143：每环周长容量（满环时即实际体数）
      const n = Math.min(cap, p.garrison.length - i);       // D-145：未满环按当前实际体数均分，不留半圈空档
      const base = ring * Math.PI / n;                      // 逐环错相半槽
      for (let s = 0; s < n; s++, i++) {
        const o = p.garrison[i];
        o.ring = ring;
        o.slotA = head + s / n * Math.PI * 2 + base;        // 相对分布锚定环首，不重置绝对相位
      }
      ring++;
    }
  }

  // R13/R14 经验 +1 与升级判定（D-141：feed 驻停态与调试入口共用；满 50 升级、+50 血上限回满、L4 定款）
  function grantExp(p) {
    p.exp += 1;
    if (p.exp >= EXP_PER_LVL) {
      p.exp = 0; p.level += 1;
      p.maxHp += 50; p.hp = p.maxHp;
      p.r = LEVEL_R[p.level];
      if (p.level === 4 && p.skin === -1) { p.skin = (Math.random() * SKINS.length) | 0; }
    }
  }

  // D-141：L4 满血星球直接入驻（未满级满血由 feed 态驻停燃烧转化，不再瞬时喂经验 + dock 弹跳）
  function feedOrDock(o, p) {
    dock(o, p);
  }

  // D-137：表面接触点 = 从星心朝 (fromX,fromY) 方向、距离 p.r + o.r + 1 的点（能量体不进入星体）
  function contactPoint(p, fromX, fromY, o) {
    const dx = fromX - p.x, dy = fromY - p.y;
    const d = Math.hypot(dx, dy) || 1;
    const R = p.r + o.r + 1;
    return { x: p.x + dx / d * R, y: p.y + dy / d * R };
  }
  // D-137：一次性把攻城体钳到接触距离 [p.r+o.r, p.r+o.r+6]，沿当前方向落位（非跨星体传送）
  function clampToContact(o, p) {
    const dx = o.x - p.x, dy = o.y - p.y;
    const d = Math.hypot(dx, dy) || 1;
    const d0 = Math.max(p.r + o.r, Math.min(p.r + o.r + 6, d));
    o.x = p.x + dx / d * d0;
    o.y = p.y + dy / d * d0;
  }

  function sendSelected(tx, ty, targetPlanet) {
    for (const o of g.selected) {
      if (o.hp <= 0) continue;
      if (o.mode === 'garrison' && o.planet) {
        o.planet.garrison = o.planet.garrison.filter(x => x !== o);
        reSlotGarrison(o.planet);            // D-142：派兵缩减重排（③/8）
      }
      const cp = (targetPlanet && (targetPlanet.owner !== o.faction
        || targetPlanet.hp < targetPlanet.maxHp || targetPlanet.level < 4))
        ? contactPoint(targetPlanet, o.x, o.y, o) : null;   // D-139 / D-141：受损或可喂经验的友方星球同样直达表面接触点
      o.mode = 'flight'; o.planet = null; o.healAcc = 0; o.drainAcc = 0;
      o.tx = cp ? cp.x : tx; o.ty = cp ? cp.y : ty;
    }
    g.selected.clear();
  }

  function resolveArrival(o) {
    let best = null, bd = 1e9;
    for (const p of g.planets) {
      const d = Math.hypot(p.x - o.x, p.y - o.y) - p.r;
      if (d < bd) { bd = d; best = p; }
    }
    if (best && bd < 14) {
      if (best.owner === o.faction) {
        // D-139：受损友方星球接触驻停回血；D-141：满血未满级接触驻停喂经验；L4 满血直接入驻
        if (best.hp < best.maxHp) {
          o.mode = 'heal'; o.planet = best; clampToContact(o, best); o.healAcc = 0;
        } else if (best.level < 4) {
          o.mode = 'feed'; o.planet = best; clampToContact(o, best); o.healAcc = 0;
        } else feedOrDock(o, best);
        return;
      }
      o.mode = 'attack'; o.planet = best; clampToContact(o, best); o.drainAcc = 0;
      return;
    }
    o.mode = 'idle';
  }

  // R6 第一段（有主→中立）+ R17：打空回中立并初始化争夺血条；R6 中立归最后攻击方分支已废止。
  // 不重置 level 与 skin（R14-2），lastHitBy 仅保留给有主星球的攻城判据。
  function planetFall(p) {
    p.owner = null;
    p.hp = p.maxHp; p.lastHitBy = null; p.acc = 0; p.accS = 0;
    p.contest = { player: 0, red: 0, blue: 0 };
    const list = p.garrison; p.garrison = [];
    for (const o of list) {
      o.mode = 'attack'; o.planet = p; o.drainAcc = 0; clampToContact(o, p);
    }
    // D-139 / D-141：星球变中立时正在回血/喂经验的体原地转攻城，避免悬空指向
    for (const o of g.orbs) {
      if ((o.mode === 'heal' || o.mode === 'feed') && o.planet === p) { o.mode = 'attack'; o.drainAcc = 0; }
    }
  }

  // R17 血条占领：胜者攻城体入驻轨道，其他阵营在星体上的攻城体原地转攻（现为有主星球，走 hp 磨制）
  function claimNeutralPlanet(p, faction) {
    p.owner = faction; p.hp = p.maxHp; p.contest = null; p.acc = 0; p.accS = 0; p.lastHitBy = null;
    for (const o of g.orbs) {
      if (o.planet !== p || o.hp <= 0) continue;
      if (o.mode !== 'attack' && o.mode !== 'heal' && o.mode !== 'feed') continue;
      o.drainAcc = 0;
      if (o.faction === faction) dock(o, p);
      else o.mode = 'attack';
    }
  }

  /** R15-1：一次遍历 g.orbs 构建可见威胁视图（O(orbs)；只读公开实体，无加速生产/透视，R15-5）。 */
  function buildThreatView() {
    const threat = new Map();                    // planetId → 来犯体数量
    for (const p of g.planets) {
      if (!p.owner || p.owner === 'player') continue;
      let t = 0;
      for (const o of g.orbs) {
        if (o.faction === p.owner) continue;
        if (o.mode === 'attack' && o.planet === p) { t++; continue; }
        if (o.mode === 'flight' && Math.hypot(o.tx - p.x, o.ty - p.y) <= p.r + 30) { t++; continue; }
        if (o.mode === 'idle' && Math.hypot(o.x - p.x, o.y - p.y) <= AI_THREAT_RADIUS) { t++; }
      }
      if (t > 0) threat.set(p.id, t);
    }
    return threat;
  }

  function launchOrb(o, tx, ty) {
    o.mode = 'flight'; o.planet = null; o.tx = tx; o.ty = ty; o.drainAcc = 0; o.healAcc = 0;
  }

  /** 找最近的友邻盈余星球（守军 - AI_DEFENSE_HOLD ≥ minSurplus；不承担受威胁星球的回援）。 */
  function nearestDonor(p, f, minSurplus, threat) {
    let best = null, bd = 1e9;
    for (const q of g.planets) {
      if (q === p || q.owner !== f) continue;
      if (threat && threat.has(q.id)) continue;
      if (q.garrison.length - AI_DEFENSE_HOLD < minSurplus) continue;
      const d = Math.hypot(q.x - p.x, q.y - p.y);
      if (d < bd) { bd = d; best = q; }
    }
    return best;
  }

  /** R15-2 防御回援 + R15-3 修血队：D-137/D-139 支援体直指表面接触点，抵达后按 heal 态每秒 1 滴回血。 */
  function sendSupport(p, f, needCount, threat) {
    const q = nearestDonor(p, f, AI_REINFORCE_MIN, threat);
    if (!q) return 0;
    const surplus = q.garrison.length - AI_DEFENSE_HOLD;
    const n = Math.min(surplus, Math.max(needCount, 4));
    const send = q.garrison.slice(0, n);
    q.garrison = q.garrison.slice(n);
    reSlotGarrison(q);                        // D-142：AI 修血/回援缩减重排（④/8）
    for (const o of send) {
      const cp = contactPoint(p, o.x, o.y, o);          // D-139：直达表面不再穿体
      launchOrb(o, cp.x, cp.y);
    }
    return send.length;
  }

  /** R15-4 进攻重估：移除 -55 恒定罚分；动态防御含守军/血量/增援期望；玩家需满足攻防比闸。 */
  function aiTargets(p, f) {
    const atk = Math.max(0, p.garrison.length - AI_DEFENSE_HOLD);
    const out = [];
    for (const q of g.planets) {
      if (q.owner === f) continue;
      let reinforce = 0;                         // 增援期望：目标方自己的来援 / 中立星的第三方争夺体（不含己方进攻波）
      for (const o of g.orbs) {
        if (o.mode !== 'flight' || Math.hypot(o.tx - q.x, o.ty - q.y) > q.r + 30) continue;
        if (q.owner ? o.faction === q.owner : o.faction !== f) reinforce += 6;
      }
      const def = q.garrison.length * 6 + q.hp * 0.25 + reinforce;
      const ratio = atk / Math.max(1, def / 6);
      if (q.owner === 'player' && ratio < AI_ATTACK_MARGIN) continue;
      const s = (q.owner ? 40 : 55) - Math.hypot(q.x - p.x, q.y - p.y) * 0.22 - def
        + (q.owner === 'player' ? 15 : 0);
      out.push({ id: q.id, owner: q.owner, score: s, def, ratio });
    }
    return out.sort((a, b) => b.score - a.score);
  }

  /** H-033 / R15：决策分层 L0 威胁视图 → L1 防御 → L2 经济（修血+升级）→ L3 进攻。 */
  function aiStep(f, threat = buildThreatView()) {
    const mine = g.planets.filter(p => p.owner === f);
    // L1 防御：受威胁星球冻结出兵，由最近的友邻盈余星球派援军/修血队
    for (const p of mine) {
      const t = threat.get(p.id) || 0;
      if (!t) continue;
      const need = Math.max(0, AI_DEFENSE_HOLD - p.garrison.length) + t + (p.hp < p.maxHp ? 4 : 0);
      sendSupport(p, f, need, threat);
    }
    // L2 / L3：未受威胁星球先经济后进攻
    for (const p of mine) {
      if (threat.has(p.id)) continue;              // 受威胁冻结出兵（R15-2）
      // R15-3 修血优先：受损且友邻守军充裕 → 派修血队（抵达按 R12 体-1血/星+1血）
      if (p.hp < p.maxHp) { sendSupport(p, f, 8, threat); continue; }
      // R15-3 定量储备升级：守军到储备线后一次性喂足 50-exp 所需经验（确保升级真实发生）
      if (p.level < 4 && p.garrison.length >= AI_UPGRADE_RESERVE) {
        const needExp = EXP_PER_LVL - p.exp;
        // 储备线 52 保证一次性喂足 50 经验后仍留 ≥2 守军，升级真实发生
        const n = Math.min(Math.max(0, p.garrison.length - 2), needExp);
        if (n > 0) {
          const send = p.garrison.slice(0, n);
          p.garrison = p.garrison.slice(n);
          reSlotGarrison(p);                  // D-142：AI 升级储备缩减重排（⑤/8）
          for (const o of send) launchOrb(o, p.x, p.y);
          continue;
        }
      }
      // L3 进攻：储备线与出兵线双重约束，防 AI 自掏空城
      if (p.garrison.length < AI_UPGRADE_RESERVE) continue;
      if (p.garrison.length - AI_DEFENSE_HOLD < AI_MIN_GARR) continue;
      const best = aiTargets(p, f)[0];
      if (!best) continue;
      const q = g.planets[best.id];
      const n = Math.min(Math.max(4, Math.floor((p.garrison.length - AI_DEFENSE_HOLD) * AI_SEND)),
        p.garrison.length - AI_DEFENSE_HOLD);
      const send = p.garrison.slice(0, n);
      p.garrison = p.garrison.slice(n);
      reSlotGarrison(p);                      // D-142：AI 进攻派兵缩减重排（⑥/8）
      for (const o of send) {
        const cp = contactPoint(q, o.x, o.y, o);   // D-137：AI 出兵同样直指表面接触点
        launchOrb(o, cp.x, cp.y);
      }
    }
  }

  function update(dt) {
    g.elapsed += dt;
    // ① R16 星球自转（中立星球也转）+ R18 无限生产（仅全场硬上限触顶时 acc 保留待产、不空耗）
    for (const p of g.planets) {
      p.rot += p.rotV * dt;
      if (!p.owner) continue;
      if (g.orbs.length >= MAX_ORBS) {
        p.acc = Math.min(p.acc, ACC_HOLD_MAX);
        p.accS = Math.min(p.accS, ACC_HOLD_MAX);
        continue;
      }
      if (p.level >= 4) {
        p.accS = Math.min(p.accS + dt, ACC_HOLD_MAX);
        while (p.accS >= 1 && g.orbs.length < MAX_ORBS) {
          p.accS -= 1; const n0 = g.orbs.length; spawnOrb(p, true);
          if (g.orbs.length > n0) g.prodCount++;
        }
      } else {
        p.acc = Math.min(p.acc + p.level * dt, ACC_HOLD_MAX);
        while (p.acc >= 1 && g.orbs.length < MAX_ORBS) {
          p.acc -= 1; const n0 = g.orbs.length; spawnOrb(p, false);
          if (g.orbs.length > n0) g.prodCount++;
        }
      }
    }
    // ② 能量体行为
    for (const o of g.orbs) {
      if (o.icd > 0) o.icd -= dt;
      if (o.mode === 'garrison') {
        const p = o.planet;
        const targetR = p.r + RING_OFFSET + o.ring * RING_GAP;
        // D-142：半径滑动收敛（现状 ring 变化时每帧用 o.ring 现算 orbitR，本就瞬跳 9px，顺手改为滑动）
        o.orbitR = o.orbitR === undefined ? targetR
                 : o.orbitR + (targetR - o.orbitR) * Math.min(1, 6 * dt);
        const w = (o.speed / o.orbitR) * dt * (o.ring % 2 ? -1 : 1);   // ω=v/r 自转不变（环绕速度=移动速度口径不破坏）
        o.angle += w;
        o.slotA += w;                                                   // 槽位随本体同速漂移：归位力只消除初始角差，不停转
        let dA = o.slotA - o.angle;
        dA = Math.atan2(Math.sin(dA), Math.cos(dA));                    // 最短角差
        o.angle += dA * Math.min(1, 8 * dt);                            // D-145：摊匀 2s+ → ≤0.4s，仍指数平滑无瞬移
        o.x = p.x + Math.cos(o.angle) * o.orbitR;
        o.y = p.y + Math.sin(o.angle) * o.orbitR;
      } else if (o.mode === 'flight') {
        const dx = o.tx - o.x, dy = o.ty - o.y, d = Math.hypot(dx, dy);
        if (d <= o.speed * dt || d < 2) { o.x = o.tx; o.y = o.ty; resolveArrival(o); }
        else { o.x += dx / d * o.speed * dt; o.y += dy / d * o.speed * dt; }
      } else if (o.mode === 'attack') {
        const p = o.planet;
        if (p.owner === o.faction) { dock(o, p); continue; }
        // D-137 接触驻停：不再每帧重算环绕坐标，位置固定在首次接触点（原地滴血）
        // R5（D-134 细化）：离散滴血 —— 累加帧时长，攒满 1s 扣整 1 滴，保持血量恒为整数
        o.drainAcc += dt;
        if (p.owner === null) {
          // R17 中立星争夺血条：星球 hp 恒满不磨空，仅攻城体每秒自损 1 滴（死亡后由 ④ 段累加阵营血条）
          while (o.drainAcc >= 1) { o.drainAcc -= 1; o.hp -= 1; }
        } else {
          p.lastHitBy = o.faction;                             // 有主星球攻城判据每帧保留（取最后攻击方）
          while (o.drainAcc >= 1) {
            o.drainAcc -= 1;
            p.hp -= 1; o.hp -= 1;                              // 双方各扣整 1 滴
          }
          if (p.hp <= 0) planetFall(p);                        // 滴血后判定，有主 → 中立（R6 第一段）
        }
      } else if (o.mode === 'heal') {
        // D-139 回血驻停：与 attack 同构，位置固定在接触点，每秒整 1 滴体 -1 / 星 +1
        const p = o.planet;
        if (p.owner !== o.faction) { o.mode = 'attack'; o.drainAcc = 0; continue; }  // 易主原地转攻城
        if (p.hp >= p.maxHp) { dock(o, p); continue; }                                // 回满即入驻轨道
        o.healAcc += dt;
        while (o.healAcc >= 1) {
          o.healAcc -= 1;
          o.hp -= 1;
          p.hp = Math.min(p.maxHp, p.hp + 1);
        }
      } else if (o.mode === 'feed') {
        // D-141 喂经验驻停：接触点每秒整 1 滴体 -1 / 星 exp +1，燃尽湮灭不 dock
        const p = o.planet;
        if (p.owner !== o.faction) { o.mode = 'attack'; o.drainAcc = 0; continue; }  // 易主保护
        if (p.hp < p.maxHp) { o.mode = 'heal'; o.healAcc = 0; continue; }            // 回血优先于喂经验
        if (p.level >= 4) { dock(o, p); continue; }                                  // 无可喂，入驻
        o.healAcc += dt;
        while (o.healAcc >= 1 && p.level < 4) {
          o.healAcc -= 1;
          o.hp -= 1;
          grantExp(p);
        }
      }
    }
    // ③ R4 / R18 体-体互撞：空间哈希网格（cell=24px，只检 3×3 邻桶），按旧 O(n²) 的 (i,j) 顺序判定，口径不变
    const CELL = 24, buckets = new Map();
    for (let i = 0; i < g.orbs.length; i++) {
      const o = g.orbs[i];
      const k = `${Math.floor(o.x / CELL)},${Math.floor(o.y / CELL)}`;
      let b = buckets.get(k);
      if (!b) { b = []; buckets.set(k, b); }
      b.push(i);
    }
    for (let i = 0; i < g.orbs.length; i++) {
      const a = g.orbs[i], cx = Math.floor(a.x / CELL), cy = Math.floor(a.y / CELL);
      const cand = [];
      for (let ox = -1; ox <= 1; ox++) for (let oy = -1; oy <= 1; oy++) {
        const b = buckets.get(`${cx + ox},${cy + oy}`);
        if (!b) continue;
        for (const j of b) if (j > i) cand.push(j);
      }
      cand.sort((u, v) => u - v);
      for (const j of cand) {
        const b = g.orbs[j];
        if (a.faction === b.faction) continue;
        const dx = a.x - b.x; if (dx > 16 || dx < -16) continue;
        const dy = a.y - b.y; if (dy > 16 || dy < -16) continue;
        const rr = a.r + b.r + 2;
        if (dx * dx + dy * dy <= rr * rr && a.icd <= 0 && b.icd <= 0) {
          a.hp -= 1; b.hp -= 1; a.icd = ORB_ICD; b.icd = ORB_ICD;
        }
      }
    }
    // ④ 死亡清理 + R17 中立星争夺血条（攻城体死亡一律给所属阵营 +1 格，先满 50 者占领）
    if (g.orbs.some(o => o.hp <= 0)) {
      const dead = g.orbs.filter(o => o.hp <= 0);
      const deadSet = new Set(dead);
      g.lastDead = dead.map(o => ({ id: o.id, hp: o.hp, faction: o.faction }));
      g.orbs = g.orbs.filter(o => o.hp > 0);
      for (const p of g.planets) {
        p.garrison = p.garrison.filter(o => !deadSet.has(o));
        reSlotGarrison(p);                    // D-142：阵亡缩减重排（⑦/8）
      }
      for (const o of dead) g.selected.delete(o);
      for (const o of dead) {
        const p = o.planet;
        if (o.mode !== 'attack' || !p || p.owner !== null) continue;
        if (!p.contest) p.contest = { player: 0, red: 0, blue: 0 };
        p.contest[o.faction] = (p.contest[o.faction] || 0) + 1;
        if (p.contest[o.faction] >= CONTEST_WIN) claimNeutralPlanet(p, o.faction);
      }
    }
    // ⑤ R7 / R15-2 敌方 AI（红蓝互不隶属；受威胁时决策加密为 0.5s，正常 2.2~3.8s）
    for (const f of ['red', 'blue']) {
      g.aiT[f] -= dt;
      if (g.aiT[f] <= 0) {
        const threat = buildThreatView();
        g.aiT[f] = g.planets.some(p => p.owner === f && threat.has(p.id))
          ? 0.5 : (2.2 + Math.random() * 1.6);
        aiStep(f, threat);
      }
    }
    // ⑥ R8 胜负：全部星球同阵营
    if (!g.winner) {
      const os = g.planets.map(p => p.owner);
      if (os.every(o => o && o === os[0])) {
        g.winner = os[0];
        notifyWinner(g.winner);
      }
    }
  }

  function notifyWinner(f) {
    const h = g.hooks || {};
    const dotNetRef = h.dotNetRef || h.ref;
    if (dotNetRef && typeof dotNetRef.invokeMethodAsync === 'function') {
      dotNetRef.invokeMethodAsync('OnWinner', f).catch(() => {});   // 断线/组件销毁静默
    } else if (typeof h.onWinner === 'function') {
      try { h.onWinner(f); } catch { /* 宿主回调失败不打断渲染 */ }
    }
  }

  function drawRealisticPlanet(p, c) {        // L4 通用建模：皮肤未定款时的 fallback / 降级路径（不删）
    const { x, y, r } = p;
    ctx.save();
    ctx.shadowColor = c.glow; ctx.shadowBlur = 26;
    ctx.fillStyle = c.dark;
    ctx.beginPath(); ctx.arc(x, y, r, 0, Math.PI * 2); ctx.fill();
    ctx.restore();
    ctx.save();
    ctx.beginPath(); ctx.arc(x, y, r, 0, Math.PI * 2); ctx.clip();
    // 受光渐变（不随转，R16-2）
    const grad = ctx.createRadialGradient(x - r * 0.45, y - r * 0.45, r * 0.1, x, y, r * 1.35);
    grad.addColorStop(0, shade(c.dark, 70)); grad.addColorStop(0.45, c.dark); grad.addColorStop(1, shade(c.dark, -60));
    ctx.fillStyle = grad; ctx.fillRect(x - r, y - r, r * 2, r * 2);
    // 云带/斑点纹理层（随 p.rot 自转，R16-1）
    ctx.save(); ctx.translate(x, y); ctx.rotate(p.rot); ctx.translate(-x, -y);
    const seed = p.id * 7 + 3;
    for (let i = 0; i < 6; i++) {
      const t = ((seed * (i + 2)) % 10) / 10;
      const by = y - r + t * r * 2;
      const bh = r * (0.10 + ((seed * (i + 5)) % 8) / 40);
      ctx.fillStyle = (i % 2 ? 'rgba(255,255,255,' : 'rgba(0,0,0,') + (0.10 + ((seed * (i + 1)) % 6) / 60) + ')';
      ctx.beginPath(); ctx.ellipse(x, by, r * 1.05, bh, 0, 0, Math.PI * 2); ctx.fill();
    }
    ctx.restore();
    // 晨昏线（变换外，不随转）
    terminator(ctx, x, y, r);
    ctx.restore();
    rim(ctx, x, y, r);
  }

  // R14 皮肤渲染：皮肤自带 glow/bl 替代阵营色辉光；种子 sr(p.id*13+7) 保证同星每帧稳定
  // R16-1/R16-2：withClip 内绕星心旋转绘制纹理，皮肤函数零改动；受光与晨昏线在恒等变换下固定朝向
  function drawSkinnedPlanet(p) {
    const { x, y, r } = p, s = SKINS[p.skin];
    if (!s) { drawRealisticPlanet(p, COLORS[p.owner || 'neutral']); return; }
    glow(ctx, x, y, r, s.glow, s.bl);
    withClip(ctx, x, y, r, () => {
      ctx.save(); ctx.translate(x, y); ctx.rotate(p.rot); ctx.translate(-x, -y);
      s.draw(ctx, x, y, r, sr(p.id * 13 + 7));
      ctx.restore();
    });
  }

  // R16-3：L1~L3 轻量旋转地貌（按 id 种子的 2~3 道色带 / 3~5 个暗斑，阵营 dark 色系 ±10% 亮度）
  function drawSmallPlanetSurface(p, c) {
    const { x, y, r } = p, R = sr(p.id * 17 + 3);
    const bands = 2 + (R() > 0.5 ? 1 : 0), spots = 3 + ((R() * 3) | 0);
    withClip(ctx, x, y, r, () => {
      ctx.save(); ctx.translate(x, y); ctx.rotate(p.rot); ctx.translate(-x, -y);
      ctx.fillStyle = c.dark; ctx.fillRect(x - r, y - r, r * 2, r * 2);
      ctx.globalAlpha = 0.75;
      for (let i = 0; i < bands; i++) {
        const by = y - r + (0.18 + R() * 0.64) * r * 2;
        const bh = r * (0.10 + R() * 0.12);
        ctx.fillStyle = shade(c.dark, i % 2 ? 24 : -24);
        ctx.beginPath(); ctx.ellipse(x, by, r * 1.15, bh, 0, 0, Math.PI * 2); ctx.fill();
      }
      ctx.fillStyle = shade(c.dark, -28);
      for (let i = 0; i < spots; i++) {
        const a = R() * Math.PI * 2, rad = R() * r * 0.62;
        ctx.beginPath(); ctx.arc(x + Math.cos(a) * rad, y + Math.sin(a) * rad,
          r * (0.08 + R() * 0.09), 0, Math.PI * 2); ctx.fill();
      }
      ctx.globalAlpha = 1;
      ctx.restore();
      terminator(ctx, x, y, r);                    // 光照层固定（R16-2）
    });
  }

  function updateHud() {
    const host = g.canvas.closest('.pw-shell') || document;
    const set = (k, v) => { const el = host.querySelector(`[data-pw-hud="${k}"]`); if (el) el.textContent = v; };
    const cnt = f => g.orbs.filter(o => o.faction === f && !o.strong).length;
    const sct = f => g.orbs.filter(o => o.faction === f && o.strong).length;
    const fmt = f => `${cnt(f)}体 ${sct(f)}特`;
    const pc = g.planets.filter(p => p.owner === 'player').length;
    const rc = g.planets.filter(p => p.owner === 'red').length;
    const bc = g.planets.filter(p => p.owner === 'blue').length;
    set('player', `${pc} 星球 / ${fmt('player')}`);
    set('red', `${rc} 星球 / ${fmt('red')}`);
    set('blue', `${bc} 星球 / ${fmt('blue')}`);
    set('time', `${Math.floor(g.elapsed)}s`);
  }

  function draw() {
    ctx.clearRect(0, 0, g.W, g.H);
    ctx.fillStyle = '#0b1020'; ctx.fillRect(0, 0, g.W, g.H);
    for (const s of g.stars) {
      ctx.globalAlpha = s.a; ctx.fillStyle = '#cdd7ee';
      ctx.fillRect(s.x, s.y, s.s, s.s);
    }
    ctx.globalAlpha = 1;
    for (const p of g.planets) {
      const c = COLORS[p.owner || 'neutral'];
      if (p.level >= 4) {
        if (p.skin >= 0) drawSkinnedPlanet(p);
        else drawRealisticPlanet(p, c);        // 防御降级：皮肤未定款时保留通用建模
      } else {
        ctx.save();
        ctx.shadowColor = c.glow; ctx.shadowBlur = p.owner ? 18 : 8;
        ctx.fillStyle = c.dark;
        ctx.beginPath(); ctx.arc(p.x, p.y, p.r, 0, Math.PI * 2); ctx.fill();
        ctx.restore();
        drawSmallPlanetSurface(p, c);              // R16-3：旋转地貌替换纯色填充，保留辉光与内环
        for (let i = 1; i < p.level; i++) {
          ctx.strokeStyle = 'rgba(255,255,255,' + (0.28 - i * 0.07) + ')'; ctx.lineWidth = 1.5;
          ctx.beginPath(); ctx.arc(p.x, p.y, p.r * (1 - i * 0.22), 0, Math.PI * 2); ctx.stroke();
        }
      }
      // 阵营描边（皮肤之上，R14-5）
      ctx.strokeStyle = c.main; ctx.lineWidth = 2.5;
      if (p.owner) ctx.setLineDash([]); else ctx.setLineDash([5, 5]);
      ctx.beginPath(); ctx.arc(p.x, p.y, p.r, 0, Math.PI * 2); ctx.stroke();
      ctx.setLineDash([]);
      // 血环
      const frac = Math.max(p.hp, 0) / p.maxHp;
      ctx.strokeStyle = frac > 0.35 ? '#dbe4f5' : '#f87171';
      ctx.lineWidth = 4;
      ctx.beginPath(); ctx.arc(p.x, p.y, p.r + 6, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * frac); ctx.stroke();
      // 等级罗马字与守军数
      ctx.fillStyle = c.main; ctx.font = 'bold 12px sans-serif'; ctx.textAlign = 'center';
      ctx.fillText(LEVEL_TXT[p.level], p.x, p.y - p.r - 12);
      ctx.fillStyle = '#f4f7ff'; ctx.font = 'bold 17px sans-serif';
      ctx.fillText(String(p.garrison.length), p.x, p.y + 6);
      if (p.owner && p.level < 4) {
        ctx.fillStyle = 'rgba(226,232,240,.65)'; ctx.font = '11px sans-serif';
        ctx.fillText(`EXP ${p.exp}/${EXP_PER_LVL}`, p.x, p.y + p.r + 16);
      }
      // R17 中立星球争夺血条：有进度的阵营各一条（宽 2×r，高 4px，间距 6px），占领后消失
      if (!p.owner && p.contest) {
        const bars = ['player', 'red', 'blue'].filter(f => (p.contest[f] || 0) > 0);
        const bw = p.r * 2, bx = p.x - p.r, by0 = p.y + p.r + 22;
        for (let i = 0; i < bars.length; i++) {
          const f = bars[i], by = by0 + i * 6;
          ctx.fillStyle = 'rgba(12,18,30,.8)'; ctx.fillRect(bx, by, bw, 4);
          ctx.fillStyle = COLORS[f].main;
          ctx.fillRect(bx, by, bw * Math.min(1, p.contest[f] / CONTEST_WIN), 4);
        }
      }
    }
    for (const o of g.orbs) {
      const c = COLORS[o.faction];
      if (o.mode === 'flight') {
        ctx.globalAlpha = 0.75;                               // D-145：飞行态半透明
        // 速度方向 6px 短尾线（指向目标）
        const dx = o.tx - o.x, dy = o.ty - o.y, d = Math.hypot(dx, dy) || 1;
        ctx.strokeStyle = c.main; ctx.lineWidth = 2;
        ctx.beginPath(); ctx.moveTo(o.x, o.y);
        ctx.lineTo(o.x + dx / d * 6, o.y + dy / d * 6); ctx.stroke();
      }
      ctx.fillStyle = c.main;
      ctx.beginPath(); ctx.arc(o.x, o.y, o.r, 0, Math.PI * 2); ctx.fill();
      if (o.mode === 'flight') ctx.globalAlpha = 1;           // 恢复，不影响后续绘制
      if (o.strong) {
        ctx.strokeStyle = '#ffffff'; ctx.lineWidth = 1.5;
        ctx.beginPath(); ctx.arc(o.x, o.y, o.r + 2.5, 0, Math.PI * 2); ctx.stroke();
        ctx.fillStyle = '#ffffff'; ctx.font = 'bold 10px sans-serif'; ctx.textAlign = 'center';
        ctx.fillText(String(o.hp), o.x, o.y - o.r - 4);
      }
      if (g.selected.has(o)) {
        ctx.strokeStyle = '#ffffff'; ctx.lineWidth = 1.5;
        ctx.beginPath(); ctx.arc(o.x, o.y, o.r + 4, 0, Math.PI * 2); ctx.stroke();
      }
    }
    if (g.drag && Math.hypot(g.drag.b.x - g.drag.a.x, g.drag.b.y - g.drag.a.y) > 6) {
      const x = Math.min(g.drag.a.x, g.drag.b.x), y = Math.min(g.drag.a.y, g.drag.b.y);
      const rw = Math.abs(g.drag.b.x - g.drag.a.x), rh = Math.abs(g.drag.b.y - g.drag.a.y);
      const c = selCircle(g.drag.a, g.drag.b);
      ctx.strokeStyle = 'rgba(255,255,255,.55)'; ctx.lineWidth = 1; ctx.setLineDash([5, 4]);
      ctx.strokeRect(x, y, rw, rh);
      ctx.strokeStyle = 'rgba(126,231,135,.85)'; ctx.lineWidth = 1.5;
      ctx.beginPath(); ctx.arc(c.cx, c.cy, c.r, 0, Math.PI * 2); ctx.stroke();
      ctx.setLineDash([]);
    }
    // HUD 每秒最多刷一次 DOM（纯客户端直写，零 SignalR 往返）
    if (Math.floor(g.elapsed) !== g.hudAt) { g.hudAt = Math.floor(g.elapsed); updateHud(); }
  }

  // ───────────── 输入（Pointer Events 统一鼠标/触摸） ─────────────
  function toWorld(e) {
    const rect = g.canvas.getBoundingClientRect();
    return { x: (e.clientX - rect.left) * g.W / rect.width, y: (e.clientY - rect.top) * g.H / rect.height };
  }
  function planetAt(x, y) {
    let best = null, bd = 1e9;
    for (const p of g.planets) {
      const d = Math.hypot(p.x - x, p.y - y);
      if (d < p.r + 12 && d < bd) { bd = d; best = p; }
    }
    return best;
  }
  function selCircle(a, b) {
    return { cx: (a.x + b.x) / 2, cy: (a.y + b.y) / 2, r: Math.hypot(b.x - a.x, b.y - a.y) / 2 };
  }
  function onPointerDown(e) {
    if (g.canvas.setPointerCapture) { try { g.canvas.setPointerCapture(e.pointerId); } catch { /* 合成事件无 pointerId */ } }
    const w = toWorld(e);
    g.drag = { a: w, b: w, t0: performance.now() };
  }
  function onPointerMove(e) { if (g.drag) g.drag.b = toWorld(e); }
  function onPointerUp(e) {
    if (!g.drag) return;
    const w = toWorld(e), dtMs = performance.now() - g.drag.t0;
    const moved = Math.hypot(w.x - g.drag.a.x, w.y - g.drag.a.y);
    if (dtMs < 300 && moved < 10) {
      if (g.selected.size) {
        const p = planetAt(w.x, w.y);
        sendSelected(p ? p.x : w.x, p ? p.y : w.y, p);
      } else g.selected.clear();
    } else {
      const c = selCircle(g.drag.a, g.drag.b);
      g.selected.clear();
      for (const o of g.orbs) {
        if (o.faction === 'player' && o.hp > 0 && Math.hypot(o.x - c.cx, o.y - c.cy) <= c.r) g.selected.add(o);
      }
    }
    g.drag = null;
  }
  function onPointerCancel() { g.drag = null; }

  // D-46 / H-032-2：document.hidden 时暂停并彻底取消 rAF；回前台重置时间基准避免跳帧
  function onVisibilityChange() {
    if (document.hidden) {
      if (g.rafId !== null) { cancelAnimationFrame(g.rafId); g.rafId = null; }
    } else if (!g.disposed && g.rafId === null) {
      g.last = performance.now();
      g.rafId = requestAnimationFrame(loop);
    }
  }
  function loop(now) {
    if (g.disposed) { g.rafId = null; return; }
    const dt = Math.min(0.05, (now - g.last) / 1000); g.last = now;
    if (!g.winner && !document.hidden) update(dt);
    draw();
    g.rafId = requestAnimationFrame(loop);
  }

  // ───────────── hooks.debug：FT PW-04/PW-05/PW-06 与功能走查用的确定性调试钩子 ─────────────
  const debug = {
    skinCount: SKINS.length,
    state: () => ({
      winner: g.winner, elapsed: g.elapsed, orbCount: g.orbs.length, selected: g.selected.size,
      flightCount: g.orbs.filter(o => o.mode === 'flight').length,
      planets: g.planets.map(p => ({ id: p.id, level: p.level, skin: p.skin, owner: p.owner,
        hp: p.hp, maxHp: p.maxHp, r: p.r, garrison: p.garrison.length, rot: p.rot, rotV: p.rotV,
        exp: p.exp, contest: p.contest ? { ...p.contest } : null })),
    }),
    // 把指定星球喂满到 L4（走真实 grantExp 升级路径，触发 R14 定款）
    feedToL4: (index, owner) => {
      const p = g.planets[index];
      if (!p) return null;
      if (owner) p.owner = owner;
      while (p.level < 4) {
        p.hp = p.maxHp; p.exp = EXP_PER_LVL - 1;
        grantExp(p);
      }
      draw();
      return { id: p.id, level: p.level, skin: p.skin, owner: p.owner, maxHp: p.maxHp, r: p.r };
    },
    planetFall: (index, lastHitBy) => {
      const p = g.planets[index];
      if (!p) return null;
      p.hp = 0.1; if (lastHitBy) p.lastHitBy = lastHitBy;   // 未传时保留攻城产生的 lastHitBy（D-134 FT-111）
      planetFall(p); draw();
      return { id: p.id, level: p.level, skin: p.skin, owner: p.owner, contest: p.contest };
    },
    // R17：走真实血条占领路径（供中立→有主不换肤等确定性场景）
    claimNeutral: (index, faction) => {
      const p = g.planets[index];
      if (!p || p.owner) return null;
      claimNeutralPlanet(p, faction); draw();
      return { id: p.id, level: p.level, skin: p.skin, owner: p.owner, contest: p.contest };
    },
    // D-134 / FT-111（PW-07）：构造确定性攻城态，并同步步进 update 验证整数滴血
    attackSetup: (index, specs = [{ faction: 'red', strong: true }], owner) => {
      const p = g.planets[index];
      if (!p) return null;
      g.orbs = []; g.selected.clear(); g.winner = null; g.lastDead = [];
      for (const q of g.planets) {
        q.owner = null; q.garrison = []; q.lastHitBy = null; q.hp = q.maxHp;
        q.contest = { player: 0, red: 0, blue: 0 };
        q.acc = -1000; q.accS = -1000;                       // 屏蔽生产累加器，避免额外体干扰滴血序列
      }
      g.aiT = { red: 999, blue: 999 };                       // 屏蔽 AI 派兵
      p.owner = owner === undefined ? (specs[0]?.faction || 'red') : owner;
      p.contest = p.owner ? null : { player: 0, red: 0, blue: 0 };
      for (const s of specs) {
        const strong = s.strong !== false;
        const o = {
          id: g.uid++, faction: s.faction || 'red', hp: strong ? STRONG_HP : 1, strong,
          r: strong ? ORB_R.strong : ORB_R.normal,
          speed: strong ? ORB_SPEED.strong : ORB_SPEED.normal,
          mode: 'attack', planet: p, ring: 0,
          angle: s.angle !== undefined ? s.angle : g.orbs.length * 0.7, icd: 0, tx: 0, ty: 0,
          drainAcc: s.drainAcc || 0, healAcc: 0,
        };
        o.x = p.x + Math.cos(o.angle) * (p.r + 8);
        o.y = p.y + Math.sin(o.angle) * (p.r + 8);
        g.orbs.push(o);
      }
      draw();
      return debug.attackProbe();
    },
    step: (dt, times = 1) => {
      for (let i = 0; i < times; i++) update(dt);
      draw();
      return debug.attackProbe();
    },
    // D-137 / FT-115（PW-11）、D-139 / FT-118（PW-14）：确定性派兵场景
    // 真实 sendSelected → contactPoint → flight → resolveArrival → attack/heal；planetHp 可指定目标星球受损血量
    flightSetup: (index, specs = [{ faction: 'red', strong: true }], owner, startDist = 50, planetHp) => {
      const p = g.planets[index];
      if (!p) return null;
      g.orbs = []; g.selected.clear(); g.winner = null; g.lastDead = [];
      for (const q of g.planets) {
        q.owner = null; q.garrison = []; q.lastHitBy = null;
        q.level = 1; q.r = LEVEL_R[1]; q.maxHp = MAX_HP; q.hp = MAX_HP; q.exp = 0; q.skin = -1;
        q.contest = { player: 0, red: 0, blue: 0 };
        q.acc = -1000; q.accS = -1000;
      }
      g.aiT = { red: 999, blue: 999 };
      p.owner = owner === undefined ? (specs[0]?.faction || 'red') : owner;
      p.contest = p.owner ? null : { player: 0, red: 0, blue: 0 };
      if (planetHp !== undefined) p.hp = Math.min(p.maxHp, planetHp);
      for (let k = 0; k < specs.length; k++) {
        const s = specs[k], strong = s.strong !== false;
        const angle = s.angle !== undefined ? s.angle : k * 0.7;
        const o = {
          id: g.uid++, faction: s.faction || 'red', hp: strong ? STRONG_HP : 1, strong,
          r: strong ? ORB_R.strong : ORB_R.normal,
          speed: strong ? ORB_SPEED.strong : ORB_SPEED.normal,
          mode: 'flight', planet: null, ring: 0, angle, icd: 0, tx: 0, ty: 0, drainAcc: 0, healAcc: 0,
          x: p.x + Math.cos(angle) * (s.startDist ?? startDist + k * 4),
          y: p.y + Math.sin(angle) * (s.startDist ?? startDist + k * 4),
        };
        g.orbs.push(o); g.selected.add(o);
      }
      sendSelected(p.x, p.y, p);
      draw();
      return debug.attackProbe();
    },
    attackProbe: () => ({
      planets: g.planets.map(p => ({ hp: p.hp, maxHp: p.maxHp, owner: p.owner, lastHitBy: p.lastHitBy,
        x: p.x, y: p.y, r: p.r, rot: p.rot, rotV: p.rotV, acc: p.acc, accS: p.accS,
        exp: p.exp, level: p.level, contest: p.contest ? { ...p.contest } : null,
        garrison: p.garrison.length })),
      orbs: g.orbs.map(o => ({ id: o.id, faction: o.faction, hp: o.hp, strong: o.strong, r: o.r,
        x: o.x, y: o.y, planetId: o.planet?.id ?? null,
        mode: o.mode, drainAcc: o.drainAcc, healAcc: o.healAcc })),
      lastDead: g.lastDead.slice(),
    }),
    // D-138 / FT-117（PW-13）：确定性生产韧性场景，支持构造全场触顶与单星守军囤积
    prodSetup: (cfg = {}) => {
      g.orbs = []; g.selected.clear(); g.winner = null; g.lastDead = []; g.prodCount = 0;
      for (const p of g.planets) {
        p.owner = null; p.level = 1; p.r = LEVEL_R[1]; p.maxHp = MAX_HP; p.hp = MAX_HP;
        p.exp = 0; p.lastHitBy = null; p.garrison = []; p.acc = 0; p.accS = 0;
        p.contest = { player: 0, red: 0, blue: 0 };
      }
      g.aiT = { red: 999, blue: 999 };
      for (const q of cfg.planets || []) {
        const p = g.planets[q.id];
        if (!p) continue;
        if (q.owner !== undefined) p.owner = q.owner;
        p.contest = p.owner ? null : { player: 0, red: 0, blue: 0 };
        if (q.level !== undefined) {
          p.level = q.level; p.r = LEVEL_R[q.level]; p.maxHp = MAX_HP + (q.level - 1) * 50; p.hp = p.maxHp;
        }
        if (q.acc !== undefined) p.acc = q.acc;
        if (q.accS !== undefined) p.accS = q.accS;
        for (let i = 0; i < (q.garrison || 0); i++) spawnOrb(p, !!q.strong);
      }
      const filler = Math.min(MAX_ORBS, Math.max(0, (cfg.totalOrbs || 0) - g.orbs.length));
      for (let i = 0; i < filler; i++) {
        g.orbs.push({ id: g.uid++, faction: 'red', x: 1560 + (i % 20) * 1.5, y: 920 + Math.floor(i / 20) * 1.5,
          hp: 1, strong: false, r: ORB_R.normal, speed: ORB_SPEED.normal,
          mode: 'idle', planet: null, ring: 0, angle: 0, icd: 0, tx: 0, ty: 0, drainAcc: 0, healAcc: 0, filler: true });
      }
      draw();
      return debug.prodProbe();
    },
    prodProbe: () => ({
      caps: { MAX_ORBS, ACC_HOLD_MAX, CONTEST_WIN },
      orbCount: g.orbs.length, prodCount: g.prodCount,
      planets: g.planets.map(p => ({ id: p.id, owner: p.owner, level: p.level,
        acc: p.acc, accS: p.accS, garrison: p.garrison.length,
        rings: p.garrison.map(o => o.ring) })),
    }),
    dropFillerOrbs: (n = 1) => {
      let removed = 0;
      g.orbs = g.orbs.filter(o => {
        if (o.filler && removed < n) { removed++; return false; }
        return true;
      });
      return debug.prodProbe();
    },
    // D-138 / FT-117：模拟战斗消耗指定星球守军（走死亡清理同口径）
    killGarrison: (index, n = 1) => {
      const p = g.planets[index];
      if (!p) return 0;
      const take = p.garrison.slice(0, n);
      const dead = new Set(take);
      for (const o of take) o.hp = 0;
      p.garrison = p.garrison.filter(o => !dead.has(o));
      reSlotGarrison(p);                      // D-142：调试阵亡缩减重排（⑧/8）
      g.orbs = g.orbs.filter(o => !dead.has(o));
      g.lastDead = [...dead].map(o => ({ id: o.id, hp: o.hp, faction: o.faction }));
      draw();
      return take.length;
    },
    // R17 / FT-121：构造受损星球（验证 feed → heal 切换）
    hurtPlanet: (index, hp) => {
      const p = g.planets[index];
      if (!p) return null;
      p.hp = Math.max(0, Math.min(p.maxHp, hp));
      draw();
      return p.hp;
    },
    // R18 / FT-119：网格化互撞与旧 O(n²) 等价性抽样（确定性混合场景逐帧对比）
    collisionParity: () => {
      const saved = { orbs: g.orbs, planets: g.planets, aiT: g.aiT, winner: g.winner,
        prodCount: g.prodCount, lastDead: g.lastDead };
      const R = sr(20261225);
      g.orbs = []; g.selected.clear(); g.winner = null;
      for (const p of g.planets) {
        p.owner = null; p.garrison = []; p.acc = -1000; p.accS = -1000;
        p.contest = { player: 0, red: 0, blue: 0 };
      }
      g.aiT = { red: 999, blue: 999 };
      const factions = ['player', 'red', 'blue'];
      for (let i = 0; i < 120; i++) {
        g.orbs.push({
          id: g.uid++, faction: factions[i % 3],
          x: 300 + (i % 12) * 18 + (R() - 0.5) * 6,
          y: 300 + Math.floor(i / 12) * 18 + (R() - 0.5) * 6,
          hp: 5, strong: true, r: ORB_R.strong, speed: 0,
          mode: 'idle', planet: null, ring: 0, angle: 0, icd: 0,
          tx: 0, ty: 0, drainAcc: 0, healAcc: 0,
        });
      }
      const snap = g.orbs.map(o => ({ hp: o.hp, icd: o.icd }));
      const ref = snap.map(s => ({ ...s }));
      // 旧 O(n²) 参考实现（与网格化判定口径一字不差）
      for (let i = 0; i < g.orbs.length; i++) {
        const a = g.orbs[i];
        for (let j = i + 1; j < g.orbs.length; j++) {
          const b = g.orbs[j];
          if (a.faction === b.faction) continue;
          const dx = a.x - b.x; if (dx > 16 || dx < -16) continue;
          const dy = a.y - b.y; if (dy > 16 || dy < -16) continue;
          const rr = a.r + b.r + 2;
          if (dx * dx + dy * dy <= rr * rr && ref[i].icd <= 0 && ref[j].icd <= 0) {
            ref[i].hp -= 1; ref[j].hp -= 1; ref[i].icd = ORB_ICD; ref[j].icd = ORB_ICD;
          }
        }
      }
      update(0.001);                                     // 真实 update 走网格化互撞
      const got = g.orbs.map(o => ({ hp: o.hp, icd: o.icd }));
      const parity = got.length === ref.length
        && got.every((v, i) => v.hp === ref[i].hp && Math.abs(v.icd - ref[i].icd) < 1e-9);
      const hits = ref.filter((v, i) => v.hp < snap[i].hp).length;
      g.orbs = saved.orbs; g.planets = saved.planets; g.aiT = saved.aiT;
      g.winner = saved.winner; g.prodCount = saved.prodCount; g.lastDead = saved.lastDead;
      g.selected.clear(); draw();
      return { parity, hits, tested: snap.length };
    },
    // H-033 / R15（FT-112~114）：确定性 AI 战略场景与决策钩子（屏蔽生产与随机计时）
    aiScenario: (cfg = {}) => {
      g.orbs = []; g.selected.clear(); g.winner = null; g.lastDead = [];
      for (const p of g.planets) {
        p.owner = null; p.level = 1; p.r = LEVEL_R[1]; p.maxHp = MAX_HP; p.hp = MAX_HP;
        p.exp = 0; p.lastHitBy = null; p.garrison = []; p.acc = -1000; p.accS = -1000;
        p.contest = { player: 0, red: 0, blue: 0 };
      }
      g.aiT = { red: 999, blue: 999 };
      for (const q of cfg.planets || []) {
        const p = g.planets[q.id];
        if (!p) continue;
        if (q.owner !== undefined) p.owner = q.owner;
        p.contest = p.owner ? null : { player: 0, red: 0, blue: 0 };
        if (q.level !== undefined) {
          p.level = q.level; p.r = LEVEL_R[q.level]; p.maxHp = MAX_HP + (q.level - 1) * 50; p.hp = p.maxHp;
        }
        if (q.hp !== undefined) p.hp = q.hp;
        if (q.exp !== undefined) p.exp = q.exp;
        for (let i = 0; i < (q.garrison || 0); i++) spawnOrb(p, !!q.strong);
      }
      for (const s of cfg.orbs || []) {
        const strong = !!s.strong;
        const o = {
          id: g.uid++, faction: s.faction || 'player', hp: strong ? STRONG_HP : 1, strong,
          r: strong ? ORB_R.strong : ORB_R.normal,
          speed: strong ? ORB_SPEED.strong : ORB_SPEED.normal,
          mode: s.mode || 'idle', planet: s.planetId !== undefined ? g.planets[s.planetId] : null,
          ring: 0, angle: 0, icd: 0, tx: s.tx || 0, ty: s.ty || 0, drainAcc: 0, healAcc: 0,
        };
        o.x = s.x !== undefined ? s.x : (o.planet ? o.planet.x + o.planet.r + 8 : (s.tx || 0));
        o.y = s.y !== undefined ? s.y : (o.planet ? o.planet.y : (s.ty || 0));
        g.orbs.push(o);
      }
      if (cfg.aiT) g.aiT = { ...g.aiT, ...cfg.aiT };
      draw();
      return debug.aiProbe();
    },
    aiStepNow: f => {
      const threat = buildThreatView();
      const threatened = g.planets.some(p => p.owner === f && threat.has(p.id));
      if (threatened) g.aiT[f] = 0.5;
      aiStep(f, threat);
      draw();
      return { ...debug.aiProbe(), threatened };
    },
    aiTargets: (f, id) => {
      const p = g.planets[id];
      return p ? aiTargets(p, f) : [];
    },
    aiProbe: () => ({
      aiT: { ...g.aiT },
      threat: [...buildThreatView().entries()],
      planets: g.planets.map(p => ({ id: p.id, owner: p.owner, level: p.level, hp: p.hp,
        maxHp: p.maxHp, exp: p.exp, garrison: p.garrison.length })),
      flights: g.orbs.filter(o => o.mode === 'flight').map(o => ({ id: o.id, faction: o.faction, tx: o.tx, ty: o.ty })),
      attack: g.orbs.filter(o => o.mode === 'attack').map(o => ({ id: o.id, faction: o.faction, planetId: o.planet?.id })),
      orbCount: g.orbs.length,
    }),
    forceWinner: f => { g.winner = f; notifyWinner(f); draw(); return g.winner; },
    restart: () => { reset(); draw(); return debug.state(); },
    rafActive: () => g.rafId !== null,
    disposeCount: () => window.__planetwarDisposed || 0,
  };
  g.hooks.debug = debug;
  window.__planetwar = debug;              // 页面内调试入口；dispose 时撤销

  g.handlers = { down: onPointerDown, move: onPointerMove, up: onPointerUp,
    cancel: onPointerCancel, vis: onVisibilityChange };
  g.canvas.addEventListener('pointerdown', g.handlers.down);
  g.canvas.addEventListener('pointermove', g.handlers.move);
  g.canvas.addEventListener('pointerup', g.handlers.up);
  g.canvas.addEventListener('pointercancel', g.handlers.cancel);
  document.addEventListener('visibilitychange', g.handlers.vis);
  INSTANCES.set(canvas, g);

  reset();
  g.rafId = requestAnimationFrame(loop);
  return debug;
}

/** H-032-2：重开一局（横幅与主按钮共用；不重建 canvas 与监听）。 */
export function restart(canvas) {
  const g = INSTANCES.get(canvas);
  if (!g || g.disposed) return null;
  g.hooks.debug.restart();
  return g.hooks.debug.state();
}

/** H-032-2：彻底取消 rAF、解绑 Pointer 与 visibilitychange 监听，防跨页泄漏（D-46 教训）。 */
export function dispose(canvas) {
  const g = INSTANCES.get(canvas);
  if (!g) return false;
  g.disposed = true;
  if (g.rafId !== null) { cancelAnimationFrame(g.rafId); g.rafId = null; }
  g.canvas.removeEventListener('pointerdown', g.handlers.down);
  g.canvas.removeEventListener('pointermove', g.handlers.move);
  g.canvas.removeEventListener('pointerup', g.handlers.up);
  g.canvas.removeEventListener('pointercancel', g.handlers.cancel);
  document.removeEventListener('visibilitychange', g.handlers.vis);
  g.orbs = []; g.planets = []; g.stars = []; g.selected.clear(); g.drag = null;
  INSTANCES.delete(canvas);
  if (window.__planetwar === g.hooks.debug) delete window.__planetwar;
  window.__planetwarDisposed = (window.__planetwarDisposed || 0) + 1;
  return true;
}
