// 多房间横版迷宫（用户 2026-12-02：森林第一层做成多个房间连成的迷宫，每间一屏横版场景；奖励区入口也在森林里）。
// 地图 C.mazes（content/maze/forest-1.json，scripts/apply-maze.cjs）。设计稿 docs/maze/forest-layer1-maze-plan.md。
// 规则：每步仍是探索系统原来抽的 3 张卡（dist/systems/exploration.js draw 不变），这里只把 3 张卡分到 3 扇门上：
//  1. 层主卡 → 层主房；2. 有固定房间的卡（リーナ 相遇、狐/狩人链、奖励区石段、休息、商店、名もなき魂、精英……）→ 那一间；
//  3. 其他卡 → 离当前房间最近、还没去过的房间，战斗卡优先战斗位、事件卡优先事件位。
// 所以抽卡比例、步数、回复窗口、数值、「轮」都和以前一样；迷宫状态（在哪间、去过哪些）存在本趟 run.maze 里。
// 纯函数部分（mapOf/state/deal/route/move）不碰 DOM，测试 tests/maze.cjs 直接调用。
const Maze=(()=>{
const ROOT='assets/maze/';
const FIGHT=['battle','swarm','ambush','elite'];
const PORT_X={L:.06,R:.94,U:.42,D:.62};
// 每张图实际画的位置（出图线程量好写在 content/maze/forest-1.json 的 rooms.<id>.x）；没写就用需求里的 42%/62%
const px=(m,room,p)=>(m.rooms[room].x&&m.rooms[room].x[p])??PORT_X[p];
const PLACEHOLDER={'forest-1':'assets/exploration/forest/layer-1.webp',chapel_crypt:'assets/exploration/zones/chapel_crypt.webp'};
const CAT=globalThis;
function maps(){return (typeof C!=='undefined'&&C.mazes)||CAT.C?.mazes||{};}
// 当前这一趟用哪张迷宫图（没有就返回 null，照旧显示卡片）。
function mapId(r){if(!r)return null;const M=maps();if(r.zone){for(const [id,m] of Object.entries(M))if(m.zone===r.zone.id&&hostOf(m,r))return id;return null;}
 for(const [id,m] of Object.entries(M))if(!m.zone&&m.dungeon===r.dungeon&&m.layer===r.layer)return id;return null;}
// 奖励区挂在哪张主图上：一般是 host；血の宴 挂在古堡 7/8/9 三层（hosts），按这一趟的层选。
function hostOf(m,r){const M=maps();return (m.hosts||[m.host]).find(h=>M[h]&&M[h].dungeon===r.dungeon&&M[h].layer===r.layer)||null;}
function mapOf(r){const id=mapId(r);if(!id)return null;const m=maps()[id];return m.zone?{id,...m,host:hostOf(m,r)}:{id,...m};}
// 迷宫状态：主图存在 r.maze，奖励区另存 r.maze.zone（离开奖励区时丢掉，主图停在入口那一间）。
function state(r){const m=mapOf(r);if(!m)return null;const root=r.maze&&r.maze.map===(r.zone?m.host:m.id)?r.maze:null;
 if(!r.zone){if(!root)r.maze={map:m.id,room:m.entry||m.start,seen:[...new Set([m.start,m.entry||m.start])],from:'L'};else if(root.zone)delete root.zone;return r.maze;}
 const host=root||(r.maze={map:m.host,room:maps()[m.host].home?.['form:zone_'+r.zone.id]||maps()[m.host].start,seen:[],from:'L'});
 if(!host.zone||host.zone.map!==m.id||host.zone.id!==r.zone.id)host.zone={map:m.id,id:r.zone.id,room:m.start,seen:[m.start],from:'L'};
 return host.zone;}
function neighbors(m,id){return Object.values(m.rooms[id].ports);}
// 从 a 到 b 的最短路（房间 id 列表，含两端）。
function route(m,a,b){if(a===b)return [a];const prev={[a]:null},q=[a];while(q.length){const c=q.shift();for(const n of neighbors(m,c))if(!(n in prev)){prev[n]=c;if(n===b){const p=[b];let k=c;while(k!==null){p.unshift(k);k=prev[k];}return p;}q.push(n);}}return [a];}
function dist(m,a,b){return route(m,a,b).length-1;}
function portTo(m,from,to){if(from===to)return null;const p=route(m,from,to);const next=p[1];for(const [k,v] of Object.entries(m.rooms[from].ports))if(v===next)return k;return null;}
function homeKey(c){if(c.kind==='character'||c.kind==='identity'||c.kind==='event'||c.kind==='form')return c.kind+':'+c.id;return c.kind;}
function isFight(c){return FIGHT.includes(c.kind);}
// 把这一步的卡分到房间：返回和 cards 一样长的房间 id 数组（同一间不会给两张卡；当前房间 = 就在这里）。
// 用户 12/03「地上的坑里有宝箱，结果这个坑给放到桥上去了」：森林 1～6 区第 0 行是树上（枝道、吊桥、树上台），长在地面上的事件（坑、泉、足迹、倒木、巢穴……）不分到这些房间。
// 以后每个事件画进固定房间的背景后，这个过滤就用不到了。
const GROUND=new Set(['forest_pit','forest_spring','forest_tracks','forest_moss','forest_log','forest_trap','forest_briar','forest_mushroom_ring','forest_sign','forest_child_toy','forest_lost','forest_tracks','state_forest_den','hidden_trail','chain_fox_3','form_tessa_burrow','form_tessa_sunrock','form_mirei_root_gap','form_lucy_forest_spring','form_eva_trap','forest_gold_purse','forest_gold_bandit_cache','rare_golden_nut','cave_lamp','cave_shrine','cave_goblin_cache','cave_roots','cave_glow_pond','cave_root_maze','bd_bone_pile','bd_scent_mark','bd_hoard','bd_warm_nest','bd_sleeping_cubs','rare_old_sword']);
function high(m,id){return /^forest-[1-6]$/.test(m.id||'')&&m.rooms[id]?.row===0;}
function roomFits(m,id,c){return !(c&&GROUND.has(c.id)&&high(m,id));}
function deal(m,st,cards){const seen=new Set(st.seen),cur=st.room,used=new Set(),out=new Array(cards.length).fill(null);
 const order=Object.keys(m.rooms).filter(id=>id!==m.boss&&m.rooms[id].slot!=='quiet');// quiet：只演剧情的房间（森はずれの丘），不分卡
 const frontier=order.filter(id=>!seen.has(id)&&neighbors(m,id).some(n=>seen.has(n)));
 const near=list=>list.slice().sort((a,b)=>dist(m,cur,a)-dist(m,cur,b)||m.rooms[a].col-m.rooms[b].col||m.rooms[a].row-m.rooms[b].row);
 cards.forEach((c,i)=>{if(c.kind==='guardian'){out[i]=m.boss;used.add(m.boss);}});
 cards.forEach((c,i)=>{if(out[i])return;const h=m.home?.[homeKey(c)];if(h&&!used.has(h)){out[i]=h;used.add(h);}});
 cards.forEach((c,i)=>{if(out[i])return;const want=isFight(c)?['fight','elite']:['event','story','rest','form','zone'];
  const free=near(frontier.filter(id=>!used.has(id)&&id!==cur&&roomFits(m,id,c))),match=free.filter(id=>want.includes(m.rooms[id].slot));
  const far=near(order.filter(id=>!seen.has(id)&&!used.has(id)&&id!==cur&&roomFits(m,id,c)));
  const pick=match[0]||free[0]||far[0]||null;if(pick){out[i]=pick;used.add(pick);}else out[i]=cur;});
 return out;}
// 不给玩家选卡（用户 2026-12-02：「不给玩家选卡了，触发什么事件按概率」）：门上不写卡的内容，只写方向和房间名，
// 进哪间就触发那间里按原来概率抽到的卡。剧情卡照旧必出：这一步有剧情卡时只开通往它的那扇门；
// 回复窗口最后一步还没休息过时，只开通往休息处的门（回复每趟中段 1 次的规则不变）。当前形态用不了的卡（提示卡）不开门。
function open(cards,f){const idx=cards.map((_,i)=>i).filter(i=>f.fits(cards[i]));
 const story=idx.filter(i=>['character','identity'].includes(cards[i].kind)||f.story(cards[i]));if(story.length)return [story[0]];
 if(f.forceRest){const rest=idx.filter(i=>cards[i].kind==='rest');if(rest.length)return rest;}
 return idx.length?idx:cards.map((_,i)=>i);}
// 走进一间房（选了门之后调用）。从哪个方向进来决定爱丽丝出现的位置。
function move(r,room){const st=state(r);if(!st)return;const m=mapOf(r);if(room===st.room)return;delete st.hx;const p=route(m,st.room,room),last=p[p.length-2];
 const back=last&&Object.entries(m.rooms[room].ports).find(([,v])=>v===last);st.from=back?back[0]:'L';st.room=room;if(!st.seen.includes(room))st.seen.push(room);}
function bg(r){const m=mapOf(r),st=m&&state(r);if(!st)return null;const rm=m.rooms[st.room],w=r.water==='high'?rm.bgHigh:r.water?rm.bgLow:null;if(w)return ROOT+m.id+'/'+w+'.webp';// 水渠水位：bgHigh/bgLow 是这张图里另一张背景的文件名（不带 .webp）
 const a=rm.art;return ROOT+m.id+'/'+(a&&!(CAT.GAME_ASSET_INDEX&&CAT.GAME_ASSET_INDEX[ROOT+m.id+'/'+st.room+'.webp'])?a:st.room)+'.webp';}// art：图还没到时借用的房间图
// 人物脚底高度（用户 2026-12-03「爱丽丝步行的地方不对」）：每张背景的路面高度在 content/maze-floors.json，apply-maze 写成 room.fy/fyHigh/fyLow。
// 图还没到、显示占位背景时返回 null（用 CSS 默认 86%）。
function floorOf(r){const m=mapOf(r),st=m&&state(r);if(!st)return null;const rm=m.rooms[st.room],b=bg(r);if(!hasArt(b))return null;return (r.water==='high'?rm.fyHigh:r.water?rm.fyLow:null)??rm.fy??null;}
function placeholder(r){const m=mapOf(r);if(!m)return null;if(PLACEHOLDER[m.id])return PLACEHOLDER[m.id];
 // 房间图还没到时用这一层/奖励区原来的背景（学院的层图不在 assets/exploration/ 下）
 const cat=typeof C!=='undefined'?C:CAT.C,own=m.zone?cat?.explorationZones?.[m.zone]?.background?.src:cat?.explorations?.[m.dungeon]?.layers?.[m.layer-1]?.background?.src;if(own)return own;return m.zone?'assets/exploration/zones/'+m.zone+'.webp':'assets/exploration/'+m.dungeon+'/layer-'+m.layer+'.webp';}
function paths(){const out=[];for(const [id,m] of Object.entries(maps()))for(const rid of Object.keys(m.rooms))out.push(ROOT+id+'/'+rid+'.webp');return out;}
// 跳过事件后走进新房间：记下这间要从下一步的卡里补一张（render 里处理）
function passTo(r,room){move(r,room);const st=state(r);if(st)st.fill=room;}
const api={roomFits,mapId,mapOf,state,deal,open,route,portTo,move,arrive,passTo,pending,bg,floorOf,placeholder,paths,spotX,active:r=>!!mapOf(r)};
if(typeof document==='undefined'||!document.createElement)return api;

/* ---------- 画面 ---------- */
const CSS=`
.mz{container-type:inline-size;position:relative;--gw:rgba(12,18,28,.86);--gb:rgba(214,190,130,.55);--gg:#e6cf95;--gt:#efe8d8;--gs:#d0c8b6;--mincho:"Yu Mincho","Hiragino Mincho ProN","Noto Serif JP",serif;display:flex;flex-direction:column;gap:8px;width:100%}
.mz-stage{--ck:1.26;--av:calc(11.7cqw * var(--ck));--fy:86%;--gy:calc(100% - var(--fy));position:relative;width:100%;aspect-ratio:2/1;max-width:100%;overflow:hidden;border-radius:8px;border:1.5px solid var(--gb);background:#0b0f0a}
.mz-bg{position:absolute;inset:0;width:100%;height:100%;object-fit:cover;object-position:center 70%}
.mz-bg.ph{filter:saturate(.9) brightness(.95)}
.mz-name{position:absolute;left:1.6cqw;top:7.5cqw;padding:.5cqw 1.6cqw;background:var(--gw);border:1px solid var(--gb);border-radius:6px;color:var(--gg);font:600 clamp(12px,1.9cqw,18px)/1.4 var(--mincho);letter-spacing:.06em}
.mz-hero{position:absolute;bottom:calc(var(--gy) - .69cqw);width:11cqw;height:13.75cqw;margin-left:-5.5cqw;background-repeat:no-repeat;background-size:400% 300%;background-position:0 50%;transition:left .55s linear,opacity .25s;pointer-events:none;z-index:3;filter:drop-shadow(0 .5cqw .4cqw #0006)}
.mz-hero.flip{transform:scaleX(-1)}
.mz-hero.walk{animation:mzWalk .44s steps(4) infinite}
.mz-hero.gone{opacity:0}
@keyframes mzWalk{from{background-position:0 0}to{background-position:133.333% 0}}
.mz-door.sign{pointer-events:auto;position:absolute;bottom:calc(var(--gy) + 18%);transform:translateX(-50%);display:flex;align-items:center;justify-content:center;padding:.45cqw 1.4cqw;border-radius:999px;background:rgba(22,18,12,.72);border:1.5px solid #e6cf95;box-shadow:0 .4cqw 1cqw #0006;color:#f3e6c4;font:inherit;cursor:pointer;z-index:4}
.mz-door.sign:hover,.mz-door.sign:focus-visible{outline:none;box-shadow:0 0 0 2px #e6cf9580,0 .4cqw 1cqw #0006}
.mz-door.sign .mz-dir{font:700 clamp(12px,1.5cqw,16px)/1.4 var(--mincho);white-space:nowrap}
.mz-door.sign[data-cat=boss]{border-color:#e05a6a}
.mz-door.sign.arrow{padding:0;width:3.2cqw;height:3.2cqw;min-width:26px;min-height:26px;border-radius:50%;background:none;border:0;box-shadow:none;color:#ffe9a8;animation:mzBlink 2.4s ease-in-out infinite}
.mz-door.sign.arrow .mz-dir{font:700 clamp(16px,2.2cqw,26px)/1 system-ui,sans-serif;text-shadow:0 0 .6cqw #000,0 0 .3cqw #000c,0 0 1.2cqw #ffd76a99}
.mz-door.sign.arrow[data-cat=boss]{color:#ff9a9a}
@keyframes mzBlink{0%,100%{opacity:.25}50%{opacity:1}}
.mz-talkwin.face{padding-left:calc(2.8cqw + 9cqw);min-height:11.6cqw}
.mz-face{position:absolute;left:1.6cqw;bottom:1.4cqw;width:8.4cqw;height:8.4cqw;border-radius:8px;border:1.5px solid var(--gb);background-color:#141b26}
.mz-line{display:block}
.mz-stage.free{cursor:pointer;touch-action:manipulation;user-select:none;-webkit-user-select:none}
.mz-stage.free .mz-hero{transition:opacity .25s}
.mz-hero,.mz-npc,.mz-thing.t-set,.mz-thing.t-icon{scale:var(--ck);transform-origin:50% 100%}
.mz-prompt{position:absolute;bottom:calc(var(--gy) + 14.5cqw * var(--ck));transform:translateX(-50%);z-index:6;display:flex;align-items:center;gap:8px;padding:5px 12px;background:var(--gw);border:1.5px solid var(--gb);border-radius:8px;color:var(--gt);font:600 clamp(13px,1.5cqw,15px)/1.4 var(--mincho);white-space:nowrap;cursor:pointer;box-shadow:0 4px 14px #0006}
.mz-prompt i{font:700 11px system-ui,sans-serif;font-style:normal;color:#241a0a;background:linear-gradient(#e6cf95,#c9a865);border-radius:3px;padding:1px 5px}
.mz-talkwin{position:absolute;left:1.9%;right:1.9%;bottom:-4.4cqw;z-index:50;min-height:8cqw;padding:2.2cqw 2.8cqw 2cqw;background:rgba(12,18,28,.97);border:1.5px solid var(--gb);border-radius:8px;color:var(--gt);font:500 clamp(14px,1.5cqw,17px)/1.9 var(--mincho);cursor:pointer;white-space:pre-line}
.mz-who{position:absolute;top:-15px;left:18px;padding:2px 14px;background:#141b26;border:1px solid var(--gb);border-radius:6px;font:600 14px/1.5 var(--mincho);color:var(--gg)}
.mz-hero.lie{transform:rotate(-90deg) translate(-30%,10%)}
.mz-talkwin::after{content:"▼";position:absolute;right:1.8cqw;bottom:.8cqw;color:var(--gg);font-size:12px;animation:mzBob 1s ease-in-out infinite}
.mz-map{position:absolute;right:1.6cqw;top:7.5cqw;width:21cqw;background:var(--gw);border:1px solid var(--gb);border-radius:8px;padding:.5cqw;z-index:5;pointer-events:none}
.mz-map svg{display:block;width:100%;height:auto}
.mz-thing{position:absolute;bottom:var(--gy);transform:translateX(-50%);display:flex;align-items:flex-end;justify-content:center;cursor:pointer;z-index:3;height:30.5%;width:21cqw;pointer-events:auto}
.mz-set{height:100%;width:auto;max-width:none;filter:saturate(.9) brightness(.97) drop-shadow(0 0 .25cqw #0003)}
.mz-tint{position:absolute;inset:0;pointer-events:none;-webkit-mask-repeat:no-repeat;mask-repeat:no-repeat;-webkit-mask-position:50% 100%;mask-position:50% 100%;-webkit-mask-size:auto 100%;mask-size:auto 100%;mix-blend-mode:color;opacity:.15}
.mz-tint.shade{mix-blend-mode:multiply;opacity:.35}
.mz-thing::before{content:'';position:absolute;left:50%;bottom:-1.2%;width:var(--sw,60%);height:5%;transform:translateX(-50%);background:radial-gradient(closest-side,#000a,#0000);opacity:.55;pointer-events:none}
.mz-thing.back{z-index:2}
.mz-aura{position:absolute;inset:0;width:100%;height:100%;object-fit:cover;pointer-events:none;z-index:2;animation:mzAura 6s ease-in-out infinite alternate}
@keyframes mzAura{from{opacity:.75;transform:translateX(-1%)}to{opacity:1;transform:translateX(1%)}}
.mz-foe{position:absolute;bottom:0;left:calc(50% + var(--dx,0px));transform:translateX(-50%) scaleX(-1);max-width:none;filter:drop-shadow(0 .5cqw .4cqw #0007);animation:mzBob 1.6s ease-in-out infinite}
.mz-thing.lurk .mz-foe{filter:brightness(.25) blur(.15cqw) drop-shadow(0 0 .6cqw #000);opacity:.85}
.mz-npc{width:11cqw;height:13.75cqw;background-repeat:no-repeat;background-size:400% 300%;background-position:0 100%;filter:drop-shadow(0 .5cqw .4cqw #0006)}
.mz-item{width:6.3cqw;height:6.3cqw;object-fit:contain;filter:drop-shadow(0 .5cqw .5cqw #0008);animation:mzBob 2s ease-in-out infinite}
.mz-bang{position:absolute;top:0;left:50%;transform:translateX(-50%);font:700 clamp(14px,2.6cqw,26px)/1 var(--mincho);font-style:normal;color:#ffe28a;text-shadow:0 0 .6cqw #000,0 0 .2cqw #000;animation:mzBob 1.2s ease-in-out infinite}
.mz-npc+.mz-bang{top:-5%}
.mz-thing.met .mz-bang{display:none}
.mz-mini .mz-thing{cursor:default}
@keyframes mzBob{50%{translate:0 -3%}}
@container appframe (max-width:700px){.mz-talkwin.face{padding-left:84px;min-height:84px}.mz-face{width:60px;height:60px;left:12px;bottom:12px}.mz-door.sign.arrow .mz-dir{font-size:20px}.mz{padding-top:64px}.mz-stage{aspect-ratio:4/3;--ck:1;--av:calc(26.2cqw * var(--ck))}.mz-bg{object-position:var(--mz-focus,30%) 70%}.mz-hero{width:24.6cqw;height:30.8cqw;margin-left:-12.3cqw;bottom:calc(var(--gy) - 1.54cqw)}.mz-thing{width:33cqw;height:47%}.mz-npc{width:24.6cqw;height:30.8cqw}.mz-item{width:10cqw;height:10cqw}.mz-name{font-size:13px;top:calc(64px + 1.6cqw)}.mz-door.sign{padding:6px 10px}.mz-door.sign .mz-dir{font-size:13px}.mz-prompt{bottom:calc(var(--gy) + 32cqw * var(--ck));font-size:14px}.mz-prompt i{display:none}.mz-talkwin{font-size:14px;line-height:1.75;padding:12px 14px 16px}.mz-map{position:static;width:100%;padding:4px}.mz-map svg{max-height:64px}}
.mz-door.sign{width:auto;min-width:0;padding:.45cqw 1.4cqw;gap:0;border-radius:999px;background:rgba(22,18,12,.72);border:1.5px solid #e6cf95;box-shadow:0 .4cqw 1cqw #0006;justify-content:center}
.mz-door.sign .mz-dir{position:static;transform:none;background:none;color:#f3e6c4;padding:0;font:700 clamp(12px,1.5cqw,16px)/1.4 var(--mincho);white-space:nowrap}
.mz-door.sign[data-cat=boss]{border-color:#e05a6a}
.mz-mini .mz-bang{display:none}
#gameRoot.dg-on .exp-stage.mz-talk,#gameRoot .exp-stage.mz-talk{position:static!important;display:block!important;padding:0!important;margin:0!important;background:none!important;border:0!important;box-shadow:none!important}
#gameRoot.dg-on .exp-stage.mz-talk>.exp-stage-media,#gameRoot .exp-stage.mz-talk>.exp-stage-media{position:static!important;display:block!important;width:100%!important;min-width:0!important;max-width:none!important;height:auto!important;aspect-ratio:auto!important;margin:0!important;padding:0!important;overflow:visible!important;background:none!important;border:0!important;border-radius:0!important;box-shadow:none!important}
.mz-talkbox{position:absolute;left:1.9%;right:1.9%;bottom:-4.4cqw;z-index:50;display:flex;flex-direction:column;align-items:flex-end;gap:12px;pointer-events:none}
.mz-talkbox>*{pointer-events:auto}
#gameRoot .mz-talkbox .exp-stage-copy,#gameRoot.dg-on .mz-talkbox .exp-stage-copy,#gameRoot.dg-on .mz-talkbox .exp-stage-actions{background:rgba(12,18,28,.97)!important}
#gameRoot .mz-talkbox .exp-stage-copy{position:relative;align-self:stretch;min-height:8cqw;margin:0!important;padding:2.2cqw 2.8cqw 1.8cqw!important;border-radius:8px!important;overflow:visible!important;max-height:none!important}
#gameRoot .mz-talkbox .exp-stage-copy>b{position:absolute;top:-15px;left:18px;margin:0;padding:2px 14px;background:#141b26;border:1px solid var(--gb);border-radius:6px;font:600 14px/1.5 var(--mincho)!important;color:var(--gg)}
#gameRoot .mz-talkbox .exp-stage-copy p{margin:0;color:var(--gt)!important;font:500 clamp(14px,1.5cqw,17px)/1.9 var(--mincho)!important}
#gameRoot .mz-talkbox .exp-stage-copy:has(.exp-outcome p)>p{display:none}
#gameRoot .mz-talkbox .exp-stage-actions{min-height:0!important;width:min(40%,400px);margin:0!important;padding:4px 6px!important;border-radius:8px!important;max-height:none!important}
#gameRoot .mz-talkbox .exp-stage-actions:empty{display:none}
#gameRoot .mz-talkbox .choice-row{border-bottom:0}
#gameRoot .mz-talkbox .choice-row>button{min-height:44px!important}
#gameRoot .mz-talkbox .choice-row>button:first-child{border-top:0!important}
#gameRoot .mz-talkbox .choice-row>button>small{display:none!important}
#gameRoot .mz-talkbox .choice-row>button.exp-next,#gameRoot .mz-talkbox button.exp-next{min-height:44px!important;margin:2px 0!important}
@container appframe (max-width:700px){.mz-talkbox{position:static;margin-top:18px;align-items:stretch}#gameRoot .mz-talkbox .exp-stage-actions{width:auto;order:2}#gameRoot .mz-talkbox .exp-stage-copy{padding:18px 14px 12px!important}#gameRoot .mz-talkbox .exp-stage-copy p{font-size:14px!important;line-height:1.75!important}}
@media (prefers-reduced-motion:reduce){.mz-door.sign.arrow{animation:none;opacity:.85}.mz-hero{transition:none}.mz-hero.walk{animation:none}}
`;
function css(){if(document.getElementById('maze-style'))return;const st=document.createElement('style');st.id='maze-style';st.textContent=CSS;document.head.appendChild(st);}
const mk=(tag,cls,txt)=>{const e=document.createElement(tag);if(cls)e.className=cls;if(txt!=null)e.textContent=txt;return e;};
const DIR={L:'← ',R:'→ ',U:'↑ ',D:'↓ '};
function image(el,src,fallback){el.onerror=()=>{if(fallback&&el.dataset.fb!=='1'){el.dataset.fb='1';el.classList.add('ph');el.src=fallback;}};if(CAT.GameAssets?.image)CAT.GameAssets.image(el,src);else el.src=src;}
// 小地图：去过的房间实心，当前房间金框，门指向的房间亮起。
function minimap(m,st,targets){const ns='http://www.w3.org/2000/svg',c0=Math.min(0,...Object.values(m.rooms).map(r=>r.col)),cols=Math.max(...Object.values(m.rooms).map(r=>r.col))+1-c0,W=cols*40,H=3*30,svg=document.createElementNS(ns,'svg');svg.setAttribute('viewBox','0 0 '+W+' '+H);svg.setAttribute('role','img');svg.setAttribute('aria-label','迷宮の地図');
 const at=id=>[(m.rooms[id].col-c0)*40+20,m.rooms[id].row*30+15],seen=new Set(st.seen),known=id=>seen.has(id)||targets.includes(id)||neighbors(m,id).some(n=>seen.has(n));
 const add=(tag,attrs)=>{const e=document.createElementNS(ns,tag);for(const k in attrs)e.setAttribute(k,attrs[k]);svg.appendChild(e);return e;};
 const done=new Set();for(const [id,r] of Object.entries(m.rooms))for(const to of Object.values(r.ports)){const k=[id,to].sort().join();if(done.has(k)||!known(id)&&!known(to))continue;done.add(k);const [x1,y1]=at(id),[x2,y2]=at(to);add('line',{x1,y1,x2,y2,stroke:seen.has(id)&&seen.has(to)?'#d6be82':'#6d6a5d','stroke-width':seen.has(id)&&seen.has(to)?2.4:1.4});}
 for(const [id,r] of Object.entries(m.rooms)){if(!known(id))continue;const [x,y]=at(id),cur=id===st.room,tg=targets.includes(id),boss=id===m.boss;
  add('rect',{x:x-13,y:y-9,width:26,height:18,rx:3,fill:boss?'#8e2f3a':seen.has(id)?'#cbbd94':tg?'#3d4a5c':'#1d242e',stroke:cur?'#ffe8a8':tg?'#e6cf95':'#6d6a5d','stroke-width':cur?2.6:tg?1.6:1,'stroke-dasharray':r.dead&&!seen.has(id)?'3 2':''});
  if(cur)add('circle',{cx:x,cy:y,r:3.6,fill:'#7a1f2b'});}
 return svg;}
// 房间里遇到的东西（用户 2026-12-02：「卡面不出现了，让玩家通过遇到的事情来直观感受发生了什么」）：
// 战斗 = 怪站在房间里，走过去碰到就开战（「玩家遇到怪，这个区域就有怪，撞上去就开战」）；
// 事件 = 房间里有一个 NPC，走过去对话才触发（「遇到事件，区域里就有npc，然后可以对话触发」）；宝箱、金币、休息等是地上的东西。
const MOBS=['mob-adventurer','mob-merchant','mob-farmer','mob-guard','mob-flower','mob-girl','mob-boy','mob-sister'];
const hash=t=>{let h=7;for(const ch of String(t))h=(h*31+ch.charCodeAt(0))>>>0;return h;};
function sideSprite(id){const sb=typeof SideBattle!=='undefined'?SideBattle:CAT.SideBattle,v=sb?.enemySprite?.(id);return v?{src:'assets/side-battle/enemies/'+v.sprite+'.webp',k:sb.scaleOf?sb.scaleOf(id):1}:null;}
// 每个事件自己的人物/物件图（assets/maze/actors/<id>.webp，Codex 出，art-requests/forest-maze-actors-2026-12-02/）：
// p=人物（话しかける）c=生物（近づく）o=物（調べる）a=全屏气氛叠层（様子を見る）。图还没到时退回路人/图标。
// 学院（用户 2026-12-02「开个线程装魔法学院」，art-requests/academy-maze-actors-2026-12-02/）；academy_treasure/coins/nameless 是学院专用的宝箱/金币/使い魔
const ACTOR={academy_portraits:'o',academy_unclaimed_parcel:'o',academy_quiet_hearth:'o',academy_blank_timetable:'o',academy_glass_display:'o',academy_sealed_envelope:'o',academy_noble_register:'p',academy_chalk_box:'o',academy_any_scribbled_answers:'o',academy_any_silent_bell:'o',academy_any_clouded_mirror:'o',academy_any_spilled_ink:'o',academy_any_forgotten_satchel:'o',academy_any_peeled_ward:'o',academy_any_infirmary_bed:'o',academy_any_courtyard_fountain:'o',academy_any_patrol_roster:'o',academy_any_dust_footprints:'o',academy_any_sparking_lamp:'o',academy_any_warded_locker:'o',academy_any_sealed_exam:'o',academy_any_founders_desk:'o',academy_any_fiona_chapel:'p',academy_colette_rumor_board:'p',academy_yustina_furnace_memory:'p',academy_milka_shortcut:'o',academy_noa_binding:'p',academy_colette_high_shelf:'c',academy_colette_dark_specimen:'p',academy_yustina_staff_cabinet:'p',academy_yustina_seal_log:'p',academy_lilia_flower:'c',academy_rize_balcony:'c',academy_safira_vein:'p',academy_nerine_whisper:'o',academy_perla_tank:'o',quest_academy_witch_1:'o',academy_gold_fee_pouch:'o',academy_red_corrections:'o',academy_chalk_drawer:'o',academy_insulated_bench:'o',academy_dummy_notes:'o',academy_hot_retort:'o',academy_lesson_crystal:'o',academy_spark_jar:'o',quest_academy_witch_2:'p',quest_academy_witch_4:'o',academy_gold_tutor:'p',academy_specimen_labels:'o',academy_dry_seedpods:'o',academy_shaded_bench:'o',academy_watering_log:'o',academy_thorn_capsule:'o',academy_night_bud:'o',academy_greenhouse_glass:'o',quest_academy_witch_5:'o',quest_academy_witch_9:'p',academy_gold_familiar_race:'p',academy_overdue_slips:'o',academy_dusty_desk:'o',academy_reading_alcove:'o',academy_fallen_catalogue:'o',academy_forbidden_shelf:'o',academy_unlisted_case:'o',academy_sealed_book:'o',quest_academy_witch_3:'o',quest_academy_witch_7:'o',academy_gold_coin_keeper:'c',academy_misaligned_chart:'o',academy_lens_drawer:'o',academy_moon_window:'a',academy_shutter_marks:'o',academy_pendulum_catch:'o',academy_night_archive:'o',academy_ink_desk:'o',quest_academy_witch_6:'o',quest_academy_witch_8:'o',academy_gold_star_offering:'o',academy_last_orders:'o',academy_spent_crucible:'o',academy_cooling_alcove:'a',academy_valve_notches:'o',academy_leaking_conduit:'o',academy_spare_core:'o',academy_barrier_shards:'o',quest_academy_witch_10:'o',quest_academy_witch_11:'o',quest_academy_witch_12:'p',academy_reading_event_1:'o',academy_reading_event_2:'o',academy_reading_event_3:'o',academy_reading_event_5:'o',academy_reading_event_6:'o',academy_binding_event_1:'o',academy_binding_event_2:'o',academy_binding_event_3:'o',academy_binding_event_5:'o',academy_binding_event_6:'o',academy_crystal_event_1:'o',academy_crystal_event_2:'o',academy_crystal_event_3:'o',academy_crystal_event_5:'o',academy_crystal_event_6:'o',ada_hidden_snacks:'o',ada_contraband:'o',ada_rumor_note:'o',ada_doll_trunk:'o',ada_warm_chimney:'o',ahg_medicinal_herb:'o',ahg_seed_drawer:'o',ahg_planting_chart:'o',ahg_shaking_pot:'o',ahg_misty_bed:'a',afc_cooling_tank:'o',afc_spare_parts:'o',afc_duty_log:'o',afc_armor_post:'c',afc_heat_haze:'a',academy_route_pass:'o',academy_route_recipe:'o',academy_route_catalogue:'o',academy_route_furnace:'o',academy_colette_vent:'o',academy_yustina_corridor:'o',academy_treasure:'o',academy_coins:'o',academy_nameless:'c',castle_mist_path:'a',castle_dream_echo:'a',castle_moon_window:'a',bf_masked_guests:'a',castle_lost_traveler:'p',castle_sheep_part:'c',castle_portraits:'o',castle_maids_gossip:'p',castle_blood_goblet:'o',castle_captive_1:'p',castle_captive_fear:'p',castle_captive_2:'o',castle_butler_tea:'p',castle_butler_queen:'p',castle_butler_colleague:'p',castle_bats_bow:'c',castle_maids_hush:'p',rare_castle_treasury:'o',form_noa_maid_uniforms:'p',form_charlotte_curtsy:'c',form_odette_portrait:'o',bf_toast:'c',bf_waltz:'p',bf_kneeling_servants:'p',bf_banquet_table:'o',bf_named_invitation:'o',bf_blood_fountain:'o',quest_forest_heart_6:'p',quest_forest_heart_2:'p',quest_forest_heart_7:'p',quest_forest_heart_10:'p',quest_forest_heart_4:'c',quest_forest_heart_3:'o',quest_forest_heart_5:'o',quest_forest_heart_9:'o',cave_lamp:'o',cave_spores:'a',cave_spore_cloud:'a',cave_shrine:'o',cave_goblin_cache:'o',cave_roots:'o',cave_glow_pond:'o',cave_scout_letter:'o',cave_root_maze:'o',forest_moonlight:'a',chain_goblin_1:'c',chain_goblin_2:'o',chain_goblin_3:'c',rare_old_sword:'o',sc_dew_web:'o',sc_moon_loom:'o',sc_trap_lines:'o',sc_tangled_bat:'c',sc_canopy_view:'o',bd_bone_pile:'o',bd_sleeping_cubs:'c',bd_scent_mark:'o',bd_hoard:'o',bd_warm_nest:'o',fg_tea_party:'c',fg_pollen_cloud:'a',fg_dew_cup:'o',fg_queen_gossip:'c',fg_honey_pot:'o',lm_moth_dance:'c',lm_false_lights:'o',lm_burnt_cloth:'o',lm_oil_jars:'o',lm_lamp_needle:'o',lm_lost_moths:'c',lv_ledger_page:'o',lv_wine_cellar:'o',lv_night_porter_violet:'p',lv_night_porter_charlotte:'p',lv_dusty_archive:'o',lv_hidden_safe:'o',lv_ledger_copy:'o',forest_spring:'o',forest_lost:'o',forest_pit:'o',forest_tracks:'o',forest_moss:'o',forest_log:'o',forest_trap:'o',forest_briar:'o',forest_nuts:'o',forest_sign:'o',forest_hive:'o',forest_owl:'o',forest_mushroom_ring:'o',forest_squirrel:'c',forest_shed_skin:'o',forest_child_toy:'o',forest_wandering_peddler:'p',forest_peddler_flee:'p',forest_gold_dice:'p',forest_gold_purse:'o',forest_gold_bandit_cache:'o',forest_gold_herb_seller:'p',forest_gold_fairy_coins:'o',state_forest_den:'o',rare_golden_nut:'o',rare_spirit_lantern:'o',rare_shooting_star:'o',chain_fox_1:'c',chain_fox_2:'c',chain_fox_3:'c',chain_hunter_1:'p',quest_forest_heart_1:'p',form_rina_prayer:'p',form_rina_bell:'p',form_rina_herb:'p',form_eva_trap:'p',form_lilia_flowers:'p',fairy_gathering:'p',form_lisette_gossip:'p',lost_villager:'p',dweller_path:'p',form_vermilia_cower:'c',form_velouria_tear:'p',form_velouria_lure:'p',form_odette_wild_hive:'p',form_odette_dance:'p',form_odette_sweet_lure:'p',form_noa_web:'c',form_noa_cocoon:'o',form_riola_toll:'p',form_riola_chase:'p',form_tessa_burrow:'p',form_tessa_sunrock:'p',form_violet_poacher:'p',form_violet_dolls:'p',form_kohaku_trail:'p',form_erna_rival:'p',form_celia_fear:'p',form_celia_castle:'p',form_charlotte_ice:'p',form_eva_elves:'p',form_milka_rune:'c',form_rize_canopy:'p',form_fiona_shrine:'p',form_lucy_forest_spring:'p',form_lisette_mist:'c',form_nemuria_servants:'p',form_vermilia_kneel:'p',form_vermilia_bats:'c',form_rouge_rumor:'p',form_rouge_wine:'p',form_mirei_root_gap:'c',form_mirei_dew:'c',forest_fog:'a',forest_wind:'a',state_forest_souls:'a',form_nemuria_lullaby:'a',treasure:'o',coins:'o',nameless:'c',rest:'o',cc_confession:'p',cc_offering_box:'o',cc_forbidden_shelf:'o',cc_holy_spring:'o',cc_excommunicated:'o',cc_seal_wedge:'o',hidden_trail:'o'};
// 水渠大迷宫的人物/物件（art-requests/mine-maze-actors-2026-12-02/，scripts/import-mine-maze-art.py 导入）
Object.assign(ACTOR,{aw_air_bubble:'o',aw_deep_current:'a',aw_drowned_chest:'o',aw_glow_school:'c',aw_old_altar:'o',aw_singing_shell:'o',aw_sunken_cart:'o',chain_cart_1:'p',chain_cart_2:'o',chain_diary_1:'o',chain_diary_2:'o',chain_diary_3:'o',chain_pearl_1:'o',chain_pearl_3:'o',cw_cool_corner:'o',cw_dropped_key:'o',cw_lost_things:'o',cw_mold_bloom:'o',cw_peephole:'o',cw_tight_squeeze:'o',form_celia_request:'o',form_charlotte_bow:'p',form_erna_guild:'o',form_erna_survey:'p',form_eva_water_spirit:'p',form_fiona_offering:'p',form_kohaku_footprints:'o',form_kohaku_scent:'p',form_lilia_dragonfly:'c',form_lisette_seal:'o',form_lucy_lost_item:'p',form_lucy_spring:'p',form_marina_channel_talk:'c',form_marina_dive:'p',form_marina_patrol:'p',form_milka_sluice_rune:'c',form_mirei_drain:'c',form_nemuria_dream_worker:'p',form_nerine_sense:'c',form_nerine_vibration:'c',form_perla_cloudy:'c',form_perla_pearl:'c',form_riola_ford:'p',form_rize_flight:'c',form_rouge_silver:'o',form_safira_coil:'c',form_safira_crystal:'c',form_tessa_shed:'c',form_velouria_lamp:'c',form_violet_inventory:'p',mct_cold_spring:'o',mct_delivery_crate:'o',mct_raw_crystal:'o',mct_sentinel_post:'c',mct_vein_map:'o',mine_cache:'o',mine_dripping_ceiling:'a',mine_flotsam:'o',mine_frog_choir:'c',mine_gold_card_game:'p',mine_gold_drain_coins:'o',mine_gold_guide:'p',mine_gold_sunken_coins:'o',mine_gold_toll_box:'o',mine_grate:'o',mine_lantern:'o',mine_leak:'o',mine_lost_worker:'p',mine_moss_bridge:'o',mine_old_notice:'o',mine_otter_cache:'o',mine_rusty_cart:'o',mine_toolbox:'o',mine_valve:'o',mine_worker_flee:'p',mpv_cloudy_pool:'o',mpv_cracked_pearl:'o',mpv_pearl_rack:'o',mpv_still_water:'a',mpv_storage_board:'o',msd_dry_shortcut:'o',msd_guild_order:'o',msd_lamp_oil:'o',msd_ration_crates:'o',msd_supply_list:'o',quest_mine_pearl_1:'p',quest_mine_pearl_2:'o',quest_mine_pearl_3:'p',quest_mine_pearl_4:'o',quest_mine_pearl_5:'o',quest_mine_pearl_6:'p',quest_mine_pearl_7:'p',quest_mine_pearl_8:'o',quest_mine_pearl_9:'o',rare_purifier_core:'o',rare_spirit_tear:'o',rare_sunken_safe:'o',sanctum_airpocket:'o',sanctum_altar:'o',sanctum_current:'a',sanctum_drain_song:'a',sanctum_glass_fish:'c',sanctum_ink_pool:'o',sanctum_maintenance_log:'o',sanctum_miasma:'a',sanctum_outlet:'o',sanctum_pearl:'o',sanctum_pearl_bed:'o',sanctum_relic:'o',sanctum_sealed_door:'o',sanctum_sentinel_rest:'c',sanctum_shadow:'c',sanctum_whirl:'o',sn_eggs:'o',sn_lookout:'o',sn_shiny_hoard:'o',sn_snapped_bridge:'o',sn_updraft:'a',state_mine_airpocket:'o',state_mine_deep:'a',state_mine_souls:'a',flood_queen:'c',flooded_bypass:'o',maintenance:'o',scent_trail:'o',air_chamber:'o'});
// 自查 2026-12-03：水渠/学院/古堡的休息、宝箱、金币、名もなき魂 专用物件图（需求 art-requests/maze-generic-actors-2026-12-03），图进资源索引后自动替换森林风格的通用图
Object.assign(ACTOR,{mine_rest:'o',mine_treasure:'o',mine_coins:'o',mine_nameless:'c',academy_rest:'o',castle_rest:'o',castle_treasure:'o',castle_coins:'o',castle_nameless:'c'});
// 事件里本来就是打怪的：直接站战斗立绘
const EVENT_FOES={forest_swarm_scatter:['slime','slime','slime'],chase:['fangRat']};
// 按比例画得太小、在房间里看不清的物件放大一点
// 风景类物件（泉、蜂巢、树洞、灌木……）放在路的里侧，比人物稍远、稍小，爱丽丝从它前面走过
const BACK=new Set(['castle_captive_2','form_odette_portrait','forest_spring','forest_briar','forest_nuts','forest_sign','forest_hive','forest_owl','forest_shed_skin','forest_log','state_forest_den','hidden_trail','form_noa_cocoon','form_noa_web','form_eva_elves','form_odette_wild_hive','chain_fox_3','form_tessa_burrow','form_tessa_sunrock','form_mirei_root_gap','form_mirei_dew','forest_squirrel','form_lucy_forest_spring','rest','cc_forbidden_shelf','cc_holy_spring','cc_confession','cc_excommunicated','cc_seal_wedge','cc_offering_box']);
const ZOOM={academy_spare_core:1.5,academy_gold_coin_keeper:1.3,academy_coins:1.6,academy_treasure:1.2,castle_blood_goblet:1.3,rare_golden_nut:1.8,coins:1.6,forest_child_toy:1.6,rare_shooting_star:1.6,forest_tracks:1.6,form_eva_trap:1.3,rare_spirit_lantern:1.4,forest_gold_purse:1.4,forest_trap:1.3,forest_spring:1.15,state_forest_den:1.15};
const LABEL={p:'話しかける',c:'近づく',o:'調べる',a:'様子を見る'};
function hasArt(src){const ix=CAT.GAME_ASSET_INDEX;return !ix||!!ix[src];}
let DUNGEON=null;
// 自查 2026-12-03：古堡（森林 7～9 层和血の宴）用自己的休息/宝箱/金币/名もなき魂物件图（castle_<种类>），没图时用通用图
function artSet(r){if(!r)return null;return r.dungeon==='forest'&&r.layer>=7?'castle':r.dungeon;}
// 当前画的地下城：宝箱/金币/名もなき魂 有 <地下城>_<种类> 的专用图就用它（学院的教材箱、廊下の金貨、弱った使い魔）
function actorKey(c){if(c.kind==='event'||c.kind==='form')return c.id;if(!['treasure','coins','nameless','rest'].includes(c.kind))return null;const own=DUNGEON&&DUNGEON+'_'+c.kind;return own&&ACTOR[own]&&hasArt('assets/maze/actors/'+own+'.webp')?own:c.kind;}
function foes(ids,ambush,label){const list=ids.map(sideSprite).filter(Boolean);return list.length?{type:'foe',list,ambush,label}:null;}
function who(c,form){if(c.kind==='guardian'||isFight(c))return foes(c.enemies||Array.from({length:Math.min(3,c.count||1)},()=>c.enemy),c.kind==='ambush',c.kind==='ambush'?'気配のするほうへ進む':'近づく')||{type:'icon',label:'近づく'};
 if(c.kind==='character'||c.kind==='identity')return {type:'walk',src:'assets/town/walk/'+c.id+'.webp',label:'話しかける'};
 if(c.kind==='shop'){const v=sideSprite('pururu')||{src:'assets/side-battle/enemies/Pururu.webp',k:1};return {type:'foe',list:[v],label:'話しかける'};}
 const key=actorKey(c),kind=key&&ACTOR[key],src=kind&&'assets/maze/actors/'+key+'.webp';
 if(src&&hasArt(src))return kind==='a'?{type:'aura',src,label:LABEL.a}:{type:'set',src,label:{treasure:'荷物を調べる',coins:'拾う',rest:'ひと休みする',nameless:'近づく'}[c.kind]||LABEL[kind],zoom:ZOOM[key]||1,back:BACK.has(key)};
 const cat=typeof C!=='undefined'?C:CAT.C,ev=c.kind==='event'&&cat?.dungeonEvents?.events?.[c.id],fights=ev?.effect?.fights;
 if(fights?.length){const f=foes(fights.map(x=>x.enemy).slice(0,3),false,'近づく');if(f)return f;}
 if(EVENT_FOES[key]){const f=foes(EVENT_FOES[key],false,'近づく');if(f)return f;}
 const icon={treasure:'荷物を調べる',coins:'拾う',rest:'ひと休みする',nameless:'近づく'}[c.kind];if(icon)return {type:'icon',label:icon};
 if(kind==='o'||kind==='a')return {type:'icon',label:LABEL[kind]};
 const mob=c.id&&c.id.startsWith('cc_')?'mob-sister':MOBS[hash(c.id||c.kind)%MOBS.length];
 return {type:'walk',src:'assets/town/walk/'+mob+'.webp',label:LABEL[kind]||'話しかける'};}
function sig(c){return c?c.kind+':'+(c.id||c.enemy||''):'';}
// 进了门、还没碰到里面的东西（存档里 r.maze.at）
function pending(r,cards){const st=state(r);const a=st&&st.at;return a&&a.step===r.step&&cards[a.i]&&sig(cards[a.i])===a.sig&&(!a.room||a.room===st.room)?a.i:-1;}
function arrive(r,room,i,cards){move(r,room);const st=state(r);if(st)st.at={step:r.step,i,sig:sig(cards[i]),room};}
function stageOf(r,form,cls){const m=mapOf(r),st=state(r),stage=mk('div','mz-stage'+(cls?' '+cls:'')),bgImg=mk('img','mz-bg');bgImg.alt='';bgImg.draggable=false;{const b=bg(r);image(bgImg,hasArt(b)?b:placeholder(r),placeholder(r));}stage.append(bgImg,mk('div','mz-name',m.rooms[st.room].name));{const f=floorOf(r);if(f)stage.style.setProperty('--fy',f+'%');}
 const hero=mk('div','mz-hero'),start=st.from==='R'?.86:st.from==='U'?px(m,st.room,'U'):st.from==='D'?px(m,st.room,'D'):.14;hero.style.left=(start*100)+'%';if(st.from==='R')hero.classList.add('flip');
 sheetOn(hero,'assets/town/walk/'+(form||'alice')+'.webp');stage.append(hero);return {stage,hero,m,st};}
function sheetOn(node,src){const probe=new Image();probe.onload=()=>{node.style.backgroundImage='url("'+probe.src+'")';};probe.onerror=()=>{node.hidden=true;};if(CAT.GameAssets?.image)CAT.GameAssets.image(probe,src);else probe.src=src;}
// 东西站的位置：离进门处远的一侧，3C/5C 这类有特别入口的房间站在入口前
function spotX(m,st){const rm=m.rooms[st.room],d=rm.x?.door;if(d!=null)return Math.min(.8,Math.max(.3,d));let base;if(st.from==='U'||st.from==='D'){const e=px(m,st.room,st.from);base=Math.min(.8,Math.max(.25,e<.5?e+.3:e-.3));}else base=st.from==='R'?.34:.66;
 // 自查 2026-12-03：东西不站在上下出口（楼梯/门）前面，也不贴着爱丽丝进来的地方；找离原位置最近的空处
 const enter=st.from==='L'?.08:st.from==='R'?.92:px(m,st.room,st.from),gates=['U','D'].filter(p=>rm.ports?.[p]).map(p=>px(m,st.room,p)),free=x=>Math.abs(x-enter)>=.22&&gates.every(g=>Math.abs(x-g)>=.13);
 if(free(base))return base;const c=[];for(let x=.26;x<=.8001;x+=.02)c.push(Math.round(x*100)/100);c.sort((a,b)=>Math.abs(a-base)-Math.abs(b-base));const gap=x=>Math.min(Math.abs(x-enter)-.09,...gates.map(g=>Math.abs(x-g)));return c.find(free)??c.reduce((a,b)=>gap(b)>gap(a)?b:a);}
// 让新画的物件融进房间：取房间背景在物件位置附近的平均颜色，用同形状的色层轻轻染一下（颜色+明暗），暗的房间（地下）物件也跟着变暗。
const TONE={};
function tone(img,x,back){const key=img.currentSrc||img.src;const k=key+'|'+Math.round(x*20)+'|'+(back?1:0);if(TONE[k])return TONE[k];
 try{const c=document.createElement('canvas');c.width=64;c.height=32;const ctx=c.getContext('2d',{willReadFrequently:true});ctx.drawImage(img,0,0,64,32);
  const x0=Math.max(0,Math.round(x*64)-8),y0=back?12:16,d=ctx.getImageData(x0,y0,16,12).data;let r=0,g=0,b=0,n=0;for(let i=0;i<d.length;i+=4){r+=d[i];g+=d[i+1];b+=d[i+2];n++;}
  r/=n;g/=n;b/=n;const lum=(r*.3+g*.59+b*.11)/255;return TONE[k]={rgb:'rgb('+(r|0)+','+(g|0)+','+(b|0)+')',lum};}catch(e){return null;}}
function blend(stage,box,im,src,x,back){const bgImg=stage.querySelector('.mz-bg');if(!bgImg)return;
 const apply=()=>{const tn=tone(bgImg,x,back);if(!tn)return;const mask='url("'+(im.currentSrc||im.src)+'")';
  const col=mk('div','mz-tint');col.style.background=tn.rgb;col.style.webkitMaskImage=col.style.maskImage=mask;box.append(col);
  if(tn.lum<.42){const sh=mk('div','mz-tint shade');sh.style.background='rgb(70,72,90)';sh.style.opacity=String(Math.min(.4,(.42-tn.lum)*1.2));sh.style.webkitMaskImage=sh.style.maskImage=mask;box.append(sh);}};
 const ready=()=>bgImg.complete&&bgImg.naturalWidth&&im.complete&&im.naturalWidth;
 const go=()=>{if(ready()){apply();return true;}return false;};if(go())return;
 const tryLater=()=>{if(!box.dataset.tinted&&go())box.dataset.tinted='1';};bgImg.addEventListener('load',tryLater);im.addEventListener('load',tryLater);}
function thing(stage,w,x,art){const g=mk('div','mz-thing t-'+w.type);g.style.left=(x*100)+'%';
 if(w.type==='foe'){w.list.forEach((f,k)=>{const im=mk('img','mz-foe');im.alt='';im.draggable=false;im.style.height='calc(var(--av) * '+(f.k||1)+')';im.style.setProperty('--dx',(k*9)+'cqw');if(CAT.GameAssets?.image)CAT.GameAssets.image(im,f.src);else im.src=f.src;g.append(im);});if(w.ambush)g.classList.add('lurk');}
 else if(w.type==='set'){if(w.back){g.classList.add('back');g.style.bottom='calc(var(--gy) + 6%)';g.style.height='26%';}const im=mk('img','mz-set');if(w.zoom>1){im.style.transform='scale('+w.zoom+')';im.style.transformOrigin='50% 96%';}im.alt='';im.draggable=false;if(CAT.GameAssets?.image)CAT.GameAssets.image(im,w.src);else im.src=w.src;const box=mk('div');box.style.cssText='position:relative;height:100%;display:flex;align-items:flex-end;justify-content:center';box.append(im);if(w.zoom>1){im.style.transform='';box.style.transform='scale('+w.zoom+')';box.style.transformOrigin='50% 96%';}g.append(box,mk('i','mz-bang','！'));blend(stage,box,im,w.src,x,!!w.back);}
 else if(w.type==='aura'){const ov=mk('img','mz-aura');ov.alt='';ov.draggable=false;if(CAT.GameAssets?.image)CAT.GameAssets.image(ov,w.src);else ov.src=w.src;stage.append(ov);g.append(mk('i','mz-bang','！'));}
 else if(w.type==='walk'){const n=mk('div','mz-npc');sheetOn(n,w.src);g.append(n,mk('i','mz-bang','！'));}
 else{const im=mk('img','mz-item');im.alt='';if(art){if(CAT.GameAssets?.image)CAT.GameAssets.image(im,art);else im.src=art;}g.append(im,mk('i','mz-bang','！'));}
 stage.append(g);return g;}
// 画出当前房间（用户 2026-12-02「森林里也要像城镇一样可以自由行动」「让玩家自己选」；Codex V2「所有移动必须经过直接相邻的房间」）：
// 爱丽丝在房间里左右自由走（←→/A D、点地面），走到左右尽头或在上下出口按 ↑↓ 就进相邻房间。出口只挂方向小路标，去过的房间才写名字。
// 这一步抽到的卡按 deal 分到房间（每步冻结一次，小地图亮着），走进那间才算一步、才出现怪/人/东西；去过的房间和没分到卡的房间只是通道，不算步数。
// 所以每趟的卡数、比例、步数、回复窗口、数值都和以前一样。怪撞上去开战，人和东西走近出「話しかける」「調べる」提示，按 Enter/Z 或点提示触发（同エルム村）。
// opt：{r, cards, step, form, disabled, hint(c), story(c), forceRest, art(c), enter(i,room), go(room), pick(i), onlooker(room)}
const SPEED=.34,HELD=new Set();let CTL=null;
function keys(){if(keys.on||typeof document==='undefined')return;keys.on=1;const map={arrowleft:'L',a:'L',arrowright:'R',d:'R',arrowup:'U',w:'U',arrowdown:'D',s:'D'};
 const live=()=>CTL&&CTL.live()&&!document.querySelector('dialog[open]');
 document.addEventListener('keydown',e=>{if(!live()||e.target.closest?.('input,textarea,select'))return;const k=e.key.toLowerCase(),d=map[k];
  if(d){e.preventDefault();if(!e.repeat)HELD.add(d);CTL.key(d);return;}
  if(k==='enter'||k===' '||k==='z'){if(e.target.closest?.('button')&&!e.target.closest('.mz'))return;e.preventDefault();CTL.act();}});
 document.addEventListener('keyup',e=>{const d=map[e.key.toLowerCase()];if(d)HELD.delete(d);});addEventListener('blur',()=>HELD.clear());}
function plan(m,st,r,cards){const key=r.step+'|'+cards.map(sig).join(',');if(!st.plan||st.plan.key!==key)st.plan={key,rooms:deal(m,st,cards)};return st.plan.rooms;}
function render(opt){css();keys();const r=opt.r;DUNGEON=artSet(r);if(!mapOf(r)||!state(r))return null;const wrap=mk('div','mz'),{stage,hero,m,st}=stageOf(r,opt.form,'free');
 const seen=new Set(st.seen),targets=plan(m,st,r,opt.cards),shown=open(opt.cards,{fits:c=>!opt.hint?.(c),story:()=>false,forceRest:!!opt.forceRest});// 自由行走后不再「剧情卡那步只开一扇门」：剧情卡留在它的房间（小地图亮着），条件满足时每步都会再抽到，其他卡照常放进新房间（用户 12/03「现在森林一只怪都没有啊」）
 const trig={};shown.forEach(i=>{if(targets[i])trig[targets[i]]=i;});
 const taken=()=>!!(st.at&&st.at.step===r.step&&opt.cards[st.at.i]&&sig(opt.cards[st.at.i])===st.at.sig);
 if(!taken()&&trig[st.room]!=null)arrive(r,st.room,trig[st.room],opt.cards);
 else if(!taken()&&st.fill===st.room){const i=fresh(st.room);if(i!=null)arrive(r,st.room,i,opt.cards);}if(st.fill)delete st.fill;// 跳过上一间的事件走进来的新房间（pass）：从这一步的卡里补一张
 const here=pending(r,opt.cards),busyHere=taken();
 const room=m.rooms[st.room],tw=mk('div','mz-talkwin'),pr=mk('div','mz-prompt');tw.hidden=true;pr.hidden=true;
 const c={x:parseFloat(hero.style.left)/100,tx:null,after:null,busy:!!opt.disabled,talk:null,walking:false,face:hero.classList.contains('flip')?-1:1};
 if(st.hx&&st.hx.room===st.room){c.x=st.hx.x;}else if(st.from==='L')c.x=.08;else if(st.from==='R')c.x=.92;hero.style.left=(c.x*100)+'%';
 const say=(t,cb,name,line)=>{tw.replaceChildren();tw.classList.remove('face');if(name)tw.append(mk('b','mz-who',name));if(line&&line[2]&&opt.paint){const f=mk('div','mz-face');if(opt.paint(f,line)){tw.append(f);tw.classList.add('face');}}tw.append(mk('span','mz-line',t));tw.hidden=false;c.talk=cb||(()=>{});HELD.clear();c.tx=null;};
 const shut=()=>{tw.hidden=true;const f=c.talk;c.talk=null;f&&f();};
 const play=(lines,done)=>{const L=lines.slice();const next=()=>{const l=L.shift();if(!l){done&&done();return;}say(l[1],next,l[0]==='地の文'?'':l[0],l);};next();};
 
 // 出口：只挂慢速闪烁的小箭头（用户 12/03「可以去的地方用一个慢速闪烁的小箭头表示」），走近边缘/楼梯时提示里才写去哪里。
 // 关门房主还没出现、或引导中不让走的出口不挂箭头。room.village：这一侧走出去回村（用户 12/03「进去之后，应该可以原路返回村庄」）。
 const ARROW={L:'◀',R:'▶',U:'▲',D:'▼'},signs=[],exits=Object.entries(room.ports).map(([p,to])=>({p,to}));if(room.village&&opt.home)exits.push({p:room.village,to:null,home:true});
 for(const e of exits){const {p,to}=e,x=p==='L'?.03:p==='R'?.97:px(m,st.room,p),name=e.home?(room.villageName||opt.home.name):(seen.has(to)||to===m.boss?m.rooms[to].name:''),closed=!e.home&&((to===m.boss&&trig[to]==null)||!!opt.block?.(to));
  const sg={p,x,to,home:!!e.home,name,closed};signs.push(sg);if(closed)continue;const b=mk('button','mz-door sign arrow');b.type='button';b.style.left=(Math.min(.97,Math.max(.03,x))*100)+'%';if(p==='U')b.style.bottom='calc(var(--gy) + 31%)';if(p==='D')b.style.bottom='max(1%, calc(var(--gy) - 7%))';
  b.dataset.cat=to===m.boss?'boss':e.home?'home':'unknown';b.append(mk('span','mz-dir',ARROW[p]));b.setAttribute('aria-label',(DIR[p]||'')+(name||'先へ'));b.onclick=ev=>{ev.stopPropagation();goTo(p==='L'?0:p==='R'?1:x,()=>exit(p));};stage.append(b);}
 // 房间里的东西：这一步走进来抽到的（怪/人/物），或者非对应形态旁观的同伴
 let th=null;
 if(here>=0){const card=opt.cards[here],w=who(card,opt.form),x=spotX(m,st),g=thing(stage,w,x,opt.art?.(card));th={x,g,foe:w.type==='foe',label:w.label,go:()=>{if(c.busy)return;c.busy=true;g.classList.add('met');pr.hidden=true;st.hx={room:st.room,x:Math.round(c.x*1000)/1000};opt.pick(here);}};}
 else if(!busyHere&&!opt.intro&&room.slot!=='quiet'){const ol=opt.onlooker?.(st.room);if(ol){const w=who({kind:'event',id:ol.id},opt.form),xs=signs.map(s=>s.p==='L'?.04:s.p==='R'?.96:s.x),x=[.5,.32,.68,.4,.6].map(v=>[v,Math.min(1,...xs.map(q=>Math.abs(q-v)))]).sort((a,b)=>b[1]-a[1]||Math.abs(a[0]-.5)-Math.abs(b[0]-.5))[0][0],g=thing(stage,w,x,null);g.classList.add('onlooker');const bang=g.querySelector('.mz-bang');if(bang)bang.remove();th={x,g,foe:false,label:w.label,go:()=>say(ol.line)};}}
 if(th)th.g.onclick=e=>{e.stopPropagation();goTo(th.x+(c.x<th.x?-.08:.08),()=>th.go());};
 // 走进没去过、也没分到卡的房间：从这一步还没定房间的卡里给它一张（战斗位优先战斗卡），所以每间新房都有东西，一步还是一张卡（用户 12/03「现在森林一只怪都没有啊」）。
 // 有固定房间的卡（剧情、角色、休息、商店、奖励区入口、层主）不挪；这一步只剩这类卡时，新房间才是空通道。
 function fresh(to){const free=shown.filter(i=>{const cd=opt.cards[i];return cd&&cd.kind!=='guardian'&&!m.home?.[homeKey(cd)]&&roomFits(m,to,cd);});if(!free.length)return null;const want=['fight','elite'].includes(m.rooms[to].slot);const pick=free.find(i=>isFight(opt.cards[i])===want)??free[0];return pick;}
 function goTo(x,after){if(c.busy||c.talk)return;c.tx=Math.min(1,Math.max(0,x));c.after=after||null;}
 function exit(p){if(c.busy)return;const back=()=>{c.x=p==='L'?.05:p==='R'?.95:c.x;HELD.clear();c.tx=null;};
  if(room.village===p&&opt.home){const no=opt.home.block?.();if(no){back();return play(no);}const fin=()=>{c.busy=true;pr.hidden=true;c.out=p==='L'?-1:p==='R'?1:0;if(!c.out)hero.classList.add('gone');setTimeout(()=>opt.home.go(),260);};const L=opt.home.lines?.();if(L&&L.length){back();c.busy=true;return play(L,fin);}return fin();}
  const to=room.ports[p];if(!to)return;
  {const no=opt.block?.(to);if(no){back();return play(no);}}
  if(to===m.boss&&trig[to]==null){back();return say('奥から強い気配がする。……今はまだ、近づけない。');}
  // 用户 12/03「假如玩家无视了，就正常掠过去啊」：房间里的人/物没理会也能走去新房间，这张卡作废、这一步走完，新房间从下一步的卡里给东西。怪还是会撞上来，不在此列。
  const skip=busyHere&&!seen.has(to)&&here>=0;if(skip&&(th?.foe||!opt.pass)){back();return say('まだ、この場所に気になるものがある。');}
  c.busy=true;pr.hidden=true;if(skip){const go=()=>opt.pass(here,to);if(p==='U'||p==='D'){hero.classList.add('gone');setTimeout(go,220);}else{c.out=p==='L'?-1:1;setTimeout(go,260);}return;}const fill=!busyHere&&trig[to]==null&&!seen.has(to)&&to!==m.boss&&m.rooms[to].slot!=='quiet'?fresh(to):null;
  const fire=()=>{if(!busyHere&&trig[to]!=null)opt.enter(trig[to],to);else if(fill!=null)opt.enter(fill,to);else opt.go?.(to);};
  if(p==='U'||p==='D'){hero.classList.add('gone');setTimeout(fire,220);}else{c.out=p==='L'?-1:1;setTimeout(fire,260);}}
 function near(){if(c.busy||c.talk)return null;
  // 自查 2026-12-03：站在楼梯/门口时先认出口（旁观的人站得近也能按 ↑↓ 走），离出口远一点才是和人/物说话
  for(const s of signs)if(!s.closed&&(s.p==='U'||s.p==='D')&&Math.abs(c.x-s.x)<.06)return {label:(s.p==='U'?'↑ ':'↓ ')+(s.name||'進む'),go:()=>exit(s.p),port:s.p};
  for(const s of signs)if(!s.closed&&(s.p==='L'&&c.x<.1||s.p==='R'&&c.x>.9))return {label:(s.p==='L'?'← ':'→ ')+(s.name||'先へ'),go:()=>exit(s.p),port:s.p};
  if(th&&!th.foe&&Math.abs(c.x-th.x)<.13)return {label:th.label,go:th.go};return null;}
 stage.addEventListener('pointerdown',e=>{if(c.talk){e.preventDefault();return shut();}if(e.target.closest('.mz-door,.mz-thing,.mz-prompt,.mz-talkwin'))return;const b=stage.getBoundingClientRect();let x=(e.clientX-b.left)/b.width;if(x<.05)x=0;if(x>.95)x=1;goTo(x);});
 pr.onpointerdown=e=>{e.stopPropagation();const n=near();n&&n.go();};
 stage.append(pr);wrap.append(tw);tw.onpointerdown=e=>{e.preventDefault();shut();};
 CTL={live:()=>wrap.isConnected,key:d=>{if(c.talk)return;if(d==='U'||d==='D'){const n=near();if(n&&n.port===d)n.go();}},act:()=>{if(c.talk)return shut();const n=near();if(n)n.go();}};
 let last=0;const tick=t=>{if(!wrap.isConnected){if(CTL&&!CTL.live())CTL=null;return;}const dt=last?Math.min(.05,(t-last)/1000):0;last=t;
  let dir=0;if(c.out)dir=c.out;else if(!c.busy&&!c.talk){const L=HELD.has('L'),R=HELD.has('R');if(L!==R){dir=L?-1:1;c.tx=null;c.after=null;}else if(c.tx!=null){const d=c.tx-c.x;if(Math.abs(d)<.008){c.tx=null;const a=c.after;c.after=null;a&&a();}else dir=Math.sign(d);}}
  if(dir){c.x+=dir*SPEED*dt;if(!c.out){if(c.x<=.015&&dir<0){c.x=.015;if(room.ports.L||room.village==='L')exit('L');else c.tx=null;}else if(c.x>=.985&&dir>0){c.x=.985;if(room.ports.R||room.village==='R')exit('R');else c.tx=null;}}c.face=dir;}
  if(th&&th.foe&&!c.busy&&Math.abs(c.x-th.x)<.09)th.go();
  hero.style.left=(c.x*100)+'%';hero.classList.toggle('flip',c.face<0);hero.classList.toggle('walk',!!dir);
  const n=near();if(n){pr.hidden=false;pr.replaceChildren(mk('i',null,'Enter'),document.createTextNode(n.label));pr.style.left=(c.x*100)+'%';}else pr.hidden=true;
  requestAnimationFrame(tick);};
 requestAnimationFrame(tick);HELD.clear();
 // 第一次进入、还没碰到的人/东西：提示一下怎么操作（只在这一趟的第一间出现一次）
 // 房间里演的剧情（开场「森はずれの丘」，用户 12/02「把开头的剧情挪到森林里，加个新房间」）：一句一句在对话框里播，播完回调
 if(opt.intro){c.busy=true;const L=opt.intro.lines.slice();const next=()=>{const l=L.shift();if(!l){c.busy=false;opt.intro.done();return;}const who=l[0]==='地の文'?'':l[0];say(l[1],next,who,l);};if(opt.intro.lie)hero.classList.add('lie');setTimeout(next,450);}
 let tipped=true;try{tipped=!!localStorage.getItem('mz-walk-tip');if(!tipped)localStorage.setItem('mz-walk-tip','1');}catch(e){}
 if(!tipped&&!opt.disabled&&!opt.intro){setTimeout(()=>{if(wrap.isConnected&&!c.talk&&!c.busy)say('←→ で歩く。部屋の端まで行くと、となりの部屋へ進める。');},300);}
 wrap.append(stage);const mp=mk('div','mz-map');mp.append(minimap(m,st,here>=0||busyHere?[]:Object.keys(trig)));wrap.append(mp);return wrap;}
// 事件对话、结果、战斗以外的画面：房间 + 爱丽丝 + 刚才碰到的那个人/东西（不出卡面）
// 用户 12/02「事件完全没有适配我们的新系统，还是原来的卡牌硬套」→ 事件、结果都在房间里演：房间全屏不换，爱丽丝站在对方旁边，
// 文字在底部对话框（game.js runStage 看到 .mz-scene 就把标题/文字/选项挪进 .mz-talkbox），同エルム村。
// 事件画面里爱丽丝留在她走到的位置（st.hx，按「調べる」时记下），不再按进门方向摆到物件左边（用户 12/03「触发事件，角色瞬移到左边」）。
function scene(r,form,c,art){css();DUNGEON=artSet(r);if(!mapOf(r)||!state(r))return null;const wrap=mk('div','mz mz-scene'),{stage,hero,m,st}=stageOf(r,form,'mz-mini');if(c){const x=spotX(m,st),w=who(c,form);thing(stage,w,x,art);const hx=st.hx&&st.hx.room===st.room?st.hx.x:x+(st.from==='R'?.14:-.14);hero.style.left=(hx*100)+'%';hero.classList.toggle('flip',hx>x);}wrap.append(stage);return wrap;}
return {...api,render,scene};
})();
