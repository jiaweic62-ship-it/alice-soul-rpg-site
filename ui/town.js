// エルム村 横版城镇（用户 2026-12-02：DNF 式横版城镇，分区域背景，能进建筑，角色有行走图）。
// 纯画面：不读写存档、数值或随机数。game.js 每次渲染调用 Town.sync(model)，不在村子里时传 null。
// 进剧情、开菜单、出发冒险都回调 game.js 原有的处理，所以剧情衔接和存档逻辑与以前完全一样。
// 变身演出只靠影缎带和形状，绝不做全屏闪光（用户 2026-11-28）。
const Town=(()=>{
const ROOT='assets/town/';
const VH=1000; // 场景虚拟高度；宽 = 背景比例 × 1000
// Codex 行走图（4×3 格：朝右走 4 帧 / 侧面待机 2+说话 2 / 正面待机 2+说话 2）。29 个形态全有
const WALK=['alice','celia','charlotte','colette','erna','eva','fiona','kohaku','lilia','lisette','lucy','marina','milka','mirei','nemuria','nerine','noa','odette','perla','rina','riola','rize','rouge','safira','tessa','velouria','vermilia','violet','yustina'];
// 会飞的形态：行走图本身已画成离地 40px 悬空、人物小约 15%（Codex 12/02 交付说明）。身高 40cm 以下另外抬到肩膀高度
const FLY=['lilia','lisette','nerine','odette','rize','velouria'];
// 场景。x 为 0～1 的比例；feet 为玩家能走的带（脚的位置占高度比例）；NPC 站在靠里的一条线 NPC_F
const NPC_F=.735;
// 2026-12-03 逐张核对路面（docs/maze/walk-floor.md）：村の入口 下沿 .90 已踩到花丛→.88；川辺 .80 以下是石桥拱面和溪水→只走 .77～.795 的路面。
const SC={
 gate:  {name:'村の入口',out:true,bg:'bg-gate',ar:2,feet:[.77,.88],left:'adventure',right:['plaza',.04],
         spots:[{x:.06,kind:'sign',label:'道標を見る'},{x:.17,kind:'sign',label:'村の外へ'},{x:.78,kind:'door',to:'guild',label:'冒険者ギルドに入る'}]},
 plaza: {name:'広場',out:true,bg:'bg-plaza',ar:2,feet:[.77,.87],left:['gate',.96],right:['manor',.04],
         spots:[{x:.23,kind:'door',to:'tailor',label:'仕立屋に入る'},{x:.40,kind:'look',label:'噴水を見る',text:'冷たい水が、絶え間なく湧き出している。'},{x:.54,kind:'board',label:'掲示板を見る'},{x:.89,kind:'door',to:'chapel',label:'礼拝堂に入る'}]},
 manor: {name:'屋敷前',out:true,bg:'bg-manor',ar:2,feet:[.77,.90],left:['plaza',.96],right:['river',.04],
         spots:[{x:.53,kind:'door',to:'mansion',label:'屋敷に入る'}]},
 river: {name:'川辺',out:true,bg:'bg-river',ar:2,feet:[.77,.795],left:['manor',.96],right:null,
         spots:[{x:.16,kind:'door',to:'storage',label:'古い倉庫に入る'},{x:.51,kind:'look',label:'川をのぞく',text:'澄んだ水が、橋の下をさらさらと流れている。'},{x:.66,kind:'door',to:'mill',label:'水車小屋に入る'}]},
 guild:  {name:'冒険者ギルド',bg:'interior-guild',ar:2,feet:[.76,.88],exit:{x:.11,back:['gate',.78]},spots:[{x:.53,kind:'look',label:'依頼の掲示を見る',text:'依頼の紙がびっしりと貼られている。森の魔物退治、薬草の採取、迷い猫探し……。'}]},
 tailor: {name:'仕立屋',bg:'interior-tailor',ar:2,feet:[.76,.88],exit:{x:.11,back:['plaza',.23]},spots:[{x:.42,kind:'look',label:'ドレスを見る',text:'繊細なレースのドレスが並んでいる。どれも手縫いのようだ。'}]},
 chapel: {name:'礼拝堂',bg:'interior-chapel',ar:2,feet:[.76,.88],exit:{x:.10,back:['plaza',.89]},spots:[{x:.87,kind:'look',label:'祭壇を見る',text:'ステンドグラスから、やわらかな光が差し込んでいる。'}]},
 mansion:{name:'屋敷',bg:'interior-mansion',ar:2,feet:[.76,.88],exit:{x:.10,back:['manor',.53]},spots:[]},
 storage:{name:'古い倉庫',bg:'interior-storage',ar:2,feet:[.76,.88],exit:{x:.10,back:['river',.16]},spots:[{x:.85,kind:'look',label:'奥を調べる',text:'壁に、消えかけた魔法陣が描かれている。古い本や水晶も置きっぱなしだ。'}]},
 mill:   {name:'水車小屋',bg:'interior-mill',ar:2,feet:[.76,.88],exit:{x:.91,back:['river',.66]},spots:[{x:.66,kind:'look',label:'石臼を見る',text:'水車がゆっくりと回り、石臼が粉をひいている。'}]},
};
const OUT=['gate','plaza','manor','river'];
// 路人（用户 12/02：城镇太空）。不可吞噬、不推进剧情，只说闲话。x2 有值的在 x～x2 之间来回走。
// talk：爱丽丝变成村里人认识的人（台本里在村中有往来的 12 人）时，路人把她当本人搭话（用户 12/02 选「重点形态专属＋其余通用」）。
// 人魔共处的世界，外形不同不会让路人吃惊；村里不认识的形态一律用 lines。
// MOB_ART 里列出已经有行走图的 id；没图的不显示。
const MOB_ART=['mob-adventurer','mob-baker','mob-boy','mob-merchant','mob-farmer','mob-flower','mob-girl','mob-granny','mob-guard','mob-sister'];
const MOBS=[
 {id:'mob-guard',sc:'gate',x:.10,cm:172,lines:['森へ行くのかい？　気をつけてな。日が暮れると魔物が増える。','村の門は夜も閉めない。帰ってくる者がいるからな。'],talk:{"rina": "リーナ、また森まで迷子を送ってきたのか？　暗くなる前に戻るんだぞ。", "eva": "エヴァさん、今日の巡回はどうでした？　遅くなると、セリアさんが心配しますよ。", "milka": "ミルカ、倉庫の方からまた大きな音がしたぞ。今度は何を作ったんだ？", "fiona": "フィオナさん、お出かけですか。お仲間の皆さんは、もう森から戻られましたか？", "celia": "セリアさん、お疲れさまです。村の依頼、いつもまとめてもらって助かってます。", "noa": "ノアさん、門まで来るなんて珍しいね。森へ出かけるのかい？", "violet": "これはメイド長殿。お嬢様の王都行き、もうすぐだそうですね。", "charlotte": "お嬢様、王立魔法学院に受かったと聞きました。門番として、鼻が高いですよ。", "erna": "エルナ、川の調べか？　手堅い依頼ばかり選ぶお前にしちゃ、面倒なのを引いたな。", "kohaku": "コハク、森の風はどうだ？　お前の見立ては、いつも細かいからな。", "rize": "川の見回りかい。上から見て、何か変わったことはあったか？", "lisette": "いつもの買い物かい？　帰り道、気をつけてな。"}},
 {id:'mob-baker',sc:'gate',x:.28,x2:.60,cm:158,lines:['焼きたてのパン、いかが？　……あら、もう売り切れちゃった。また明日ね。'],talk:{"rina": "リーナちゃん、教会の分のパン、取っておいたわよ。", "eva": "エヴァさん、巡回にパンを持っていって。森で遅くなっても、お腹がすかないように。", "milka": "ミルカちゃん、お菓子ばかりじゃなくて、たまにはパンも食べなさいね。", "fiona": "フィオナさん、礼拝堂のお茶菓子、また焼いておきましょうか？", "celia": "セリアさん、今夜もお仲間と宿で夕食？　パンを多めに届けておくわね。", "noa": "ノアちゃん、店番お疲れさま。手が離せないなら、パンを届けてあげるわ。", "violet": "メイド長さん、お嬢様の旅のお弁当に、日持ちするパンを焼きましょうか？", "charlotte": "まあ、お嬢様。王都へ行かれる前に、お好きなパンを焼いておきますね。", "erna": "エルナちゃん、また昼ごはん抜き？　報酬が出るまで、これでつないでおきなさい。", "kohaku": "コハクちゃん、匂いでわかっちゃった？　焼きたて、一つだけよ。", "rize": "見回りご苦労さま。飛びながらでも食べやすいように、小さいパンにしておくわね。", "lisette": "あら、いらっしゃい。いつものでいいのよね？"}},
 {id:'mob-flower',sc:'plaza',x:.31,cm:152,lines:['お花はいかがですか？　礼拝堂に飾っていく人が多いんですよ。'],talk:{"rina": "リーナちゃん、教会に飾るお花、今日はどれにする？", "eva": "エヴァさん、森で珍しい花を見つけたら、場所を教えてくださいね。", "milka": "ミルカちゃん、倉庫の窓辺にお花を置いたら？　少しは静かな気分になるかも。", "fiona": "フィオナさん、礼拝堂のお花、そろそろ替えどきですね。", "celia": "セリアさん、宿の食卓に一輪いかがですか？　みんなで囲むなら、にぎやかな色がいいですよ。", "noa": "ノアさん、服の飾りに使うお花、見ていきませんか？", "violet": "メイド長さん、お屋敷に飾るお花、白いのを用意してありますよ。", "charlotte": "お嬢様、学院のお部屋に飾るお花、押し花にしてお持ちになりませんか？", "erna": "エルナちゃん、お仕事の合間に、たまにはお花でも眺めていってね。", "kohaku": "コハクちゃん、この花、匂いが強すぎた？　顔、しかめてるよ。", "rize": "見回りの途中ですか？　川沿いのお花、今年はよく咲いてますよね。", "lisette": "いつものお買い物ですか？　よかったら、帰り道にお花もどうぞ。"}},
 {id:'mob-boy',sc:'plaza',x:.44,x2:.60,cm:125,lines:['えいっ！　ぼくは大きくなったら、すごい騎士になるんだ！'],talk:{"rina": "リーナ姉ちゃん！　また本を泥だらけにしたって、ほんと？", "eva": "エヴァ姉ちゃん、弓の撃ち方教えて！　……だめ？　見回りがあるから？", "milka": "ミルカ姉ちゃん、倉庫の魔像、また見せてよ！　椅子まで運んじゃうやつ！", "fiona": "フィオナ姉ちゃん、転んだところ、もう治ったよ！", "celia": "セリア姉ちゃん！　刀、ちょっとだけ見せて！　……だめ？", "noa": "ノア姉ちゃん、糸で布をびゅーんって引き寄せるやつ、もう一回やって！", "violet": "うわ、メイド長だ！　……ぼく、まだ何もしてないよ！", "charlotte": "お嬢様、学院に行っちゃうの？　すごい魔法使いになって帰ってきてね！", "erna": "エルナ姉ちゃん、剣の振り方、また教えてよ！", "kohaku": "コハク姉ちゃん、かくれんぼしよう！　……あ、すぐ見つかっちゃうか。", "rize": "見回りの姉ちゃんだ！　ねえ、橋の上をもう一回飛んでみせて！", "lisette": "お姉ちゃん、また買い物？　いい匂いのする包みだね。"}},
 {id:'mob-girl',sc:'plaza',x:.49,cm:118,lines:['このお人形、おばあちゃんが作ってくれたの。かわいいでしょ？'],talk:{"rina": "リーナお姉ちゃん、このお人形にも、お祈りを教えてあげて。", "eva": "エヴァお姉ちゃんのお耳、長くてきれい……。", "milka": "ミルカお姉ちゃん、お人形が歩く魔法、かけてくれる？", "fiona": "フィオナお姉ちゃん、お人形がけがしたの。なおしてくれる？", "celia": "セリアお姉ちゃん、かっこいい……。お人形にも刀、持たせようかな。", "noa": "ノアお姉ちゃん、お人形のお洋服、いつか作ってくれる？", "violet": "メイド長さん、お茶会のやり方、教えてください。お人形とするの。", "charlotte": "お嬢様の新しいお洋服、すてき！　わたしも大きくなったら、学院に行けるかな。", "erna": "エルナお姉ちゃん、冒険のお話、聞かせて！", "kohaku": "コハクお姉ちゃんのお耳、ふわふわ。さわってもいい？", "rize": "はねのお姉ちゃん、きらきらしてる……。お人形にも、はねをつけてあげたいな。", "lisette": "お姉ちゃん、またお買い物？　いつも同じお店だね。"}},
 {id:'mob-granny',sc:'plaza',x:.72,cm:145,lines:['この噴水はね、わたしが子どもの頃から一度も止まったことがないのよ。'],talk:{"rina": "リーナちゃん、また叱られたのかい？　失敗しても、ちゃんと帰ってくればいいんだよ。", "eva": "エヴァさん、森の見回り、いつもありがとうねえ。おかげで安心して暮らせるよ。", "milka": "ミルカちゃん、倉庫の音、ここまで聞こえたよ。元気なのはいいことだけどねえ。", "fiona": "フィオナさん、教会の仕事まで手伝ってくれて、本当に助かってるよ。", "celia": "セリアさん、あんたたちが村にいてくれると、みんな安心して眠れるよ。", "noa": "ノアちゃん、この前お直ししてもらった服、とても着やすいよ。", "violet": "メイド長さん、お嬢様の支度で大変だねえ。無理はしないようにね。", "charlotte": "お嬢様、学院へ行かれるんですってねえ。村がさびしくなりますよ。", "erna": "エルナちゃん、ちゃんとご飯を食べてるかい？　冒険者は体が資本だよ。", "kohaku": "コハクちゃん、今日も元気だねえ。その明るさで、こっちまで若返るよ。", "rize": "川の見回り、ご苦労さまだねえ。あんたが飛んでいると、橋を渡るのも安心だよ。", "lisette": "おや、いつもの買い物かい。気をつけてお帰り。"}},
 {id:'mob-merchant',sc:'manor',x:.18,x2:.84,cm:168,lines:['王都から来た行商人さ。小さな村だが、いい人ばかりだね。'],talk:{"rina": "修道女さん、教会で使う蝋燭、安くしておくよ。", "eva": "エルフの弓使いさん、王都で仕入れた弦があるよ。見ていくかい？", "milka": "魔術師のお嬢さん、何か探し物かい？　あいにく、魔像の部品は扱ってないよ。", "fiona": "シスター、傷薬の材料を王都からいくつか仕入れてきましたよ。", "celia": "刀の手入れ用の油、いいのがあるよ。腕利きの人ほど道具を大事にするからね。", "noa": "仕立屋さん！　王都で流行りの布、仕入れてきたよ。見ていくかい？", "violet": "これはお屋敷のメイド長さん。お嬢様の旅支度、足りないものはありませんか？", "charlotte": "これはお嬢様！　王立魔法学院へ行かれるそうで。王都のことなら、何でも聞いてくださいよ。", "erna": "冒険者さん、採水用の瓶なら安くしておくよ。……え、ギルドで足りてる？", "kohaku": "犬族のお嬢さん、王都名物の干し肉はどうだい？", "rize": "空から見回りとは、ご苦労なことだね。王都でも、あんなに身軽な人はなかなかいないよ。", "lisette": "おや、この村のお得意さんかい？　たまには、うちの品も見ていっておくれ。"}},
 {id:'mob-farmer',sc:'river',x:.82,cm:168,lines:['今年は麦の出来がいい。水車小屋も忙しくなるぞ。'],talk:{"rina": "リーナちゃん、教会に麦を届けといたからな。", "eva": "エヴァさん、また遠くまで足跡を追ってたのかい？　森番も大変だなあ。", "milka": "ミルカ、倉庫の音が畑まで聞こえたぞ。また何か作ってるのか？", "fiona": "シスター、今年の収穫も、無事を祈っておいてくださいよ。", "celia": "セリアさん、稽古の声が畑まで聞こえるよ。頼もしいねえ。", "noa": "ノアさん、作業着の膝がまた破れちまってな。今度見てくれるかい。", "violet": "メイド長さん、お屋敷の野菜、明日の朝に届けますんで。", "charlotte": "お嬢様、こんな川辺まで……。王都へ行く前に、村を見て回ってるのかい？", "erna": "エルナ、川の濁りの調べはどうなった？　畑の水にも関わるんでな。", "kohaku": "コハク、川の匂いはどうだ？　水車小屋の薬師さんと調べてるんだろ？", "rize": "見回りご苦労さん。橋の上を飛んでくれると、子どもらが川に近づかなくて助かるよ。", "lisette": "買い物の帰りかい。気をつけて帰りなよ。"}},
 {id:'mob-adventurer',sc:'guild',x:.36,cm:170,lines:['ギルドの依頼、今日も森の魔物退治ばかりだ。たまには遠くへ行ってみたいよ。'],talk:{"rina": "見習いの修道女さん、ギルドに用事かい？　迷子の届けなら、受付だよ。", "eva": "エヴァさん、森の様子はどうでした？　あんたの見立てなら間違いないからな。", "milka": "ミルカ、腕試しなら俺が相手に……いや、やっぱりやめとく。", "fiona": "シスター、怪我人の手当て、いつもありがとうございます。", "celia": "セリアさん！　村の依頼、まとめてくれて助かってます。次の仕事、俺にも回してください！", "noa": "仕立屋のノアさん！　外套の裾が破れちまって……。直してもらえるかい？", "violet": "お屋敷のメイド長さんがギルドに？　王都までの護衛なら、俺が受けますよ！", "charlotte": "お嬢様がギルドに！？　ご依頼でしたら、どうぞ受付へ。", "erna": "エルナ、川の依頼を受けたんだって？　薬代は報酬と別にしてもらえよ。", "kohaku": "コハク、川の調べに呼ばれたんだってな。お前の鼻なら……いや、鼻だけじゃないか。悪い。", "rize": "川の見回りの人だな。上から見て、魔物の動きはどうだった？", "lisette": "あんた、よく村で見かけるね。ギルドに依頼かい？"}},
 {id:'mob-sister',sc:'chapel',x:.40,cm:160,lines:['ようこそ、礼拝堂へ。どうぞ、ゆっくりしていってくださいね。'],talk:{"rina": "リーナ、お使いご苦労さま。祈祷書は、もう乾いた？", "eva": "エヴァさん、巡回の前に、旅の無事をお祈りしていきますか？", "milka": "ミルカちゃん、また何か壊して、お説教から逃げてきたのですか？", "fiona": "フィオナさん、薬の仕分けの籠、奥に置いておきました。", "celia": "セリアさん、皆さんの無事を、今日もお祈りしておきますね。", "noa": "ノアさん、祭壇の布の繕い、いつかお願いできますか？", "violet": "メイド長さん、お嬢様の旅立ちの日には、こちらでもお祈りいたします。", "charlotte": "お嬢様、学院でも健やかに過ごせますように。旅立ちの前に、お祈りしましょうか。", "erna": "エルナさん、川の調べで手が荒れていませんか？　傷薬ならありますよ。", "kohaku": "コハクさん、香の匂いが苦手でしたら、窓を開けておきますね。", "rize": "見回りの方ですね。ステンドグラスの光で、翅がきれいに透けていますよ。", "lisette": "ようこそ。広場でよくお見かけしますね。どうぞ、ゆっくりしていってください。"}},
];

// 角色的「地点」→ 场景和位置（content/chapter1-v2/characters.json 的 place）
const PLACES=[['仕立屋','tailor',.70],['屋敷・衣装室','mansion',.36],['屋敷・私室','mansion',.74],['屋敷','mansion',.55],['冒険者ギルド','guild',.72],['川辺','river',.27],['古い倉庫','storage',.62],['礼拝堂','chapel',.68],['村はずれの稽古場','river',.92]];
function placeOf(place){for(const [k,sc,x] of PLACES)if(place&&place.startsWith(k))return [sc,x];return ['plaza',.66];}
const cap=id=>id.charAt(0).toUpperCase()+id.slice(1);
function paths(){const out=[];for(const k in SC)out.push(ROOT+SC[k].bg+'.webp');for(const id of WALK.concat(MOB_ART))out.push(ROOT+'walk/'+id+'.webp');return out;}
const bgOf=place=>ROOT+SC[placeOf(place)[0]].bg+'.webp';
if(typeof document==='undefined'||typeof window==='undefined'||!document.createElement||!document.head||typeof requestAnimationFrame!=='function'||typeof Image!=='function')return {paths,bgOf,sync(){},visible:()=>false};

/* ---------- 画面 ---------- */
const CSS=`
/* 外观与迷宫界面（scripts/dungeon-ui.css）同一套：深蓝半透明窗口、淡金细边、金色主按钮；标题和名字用明朝体，正文用系统字体（用户 2026-12-02：城镇和迷宫不能割裂）。 */
#town{--gw:rgba(12,18,28,.86);--gb:rgba(214,190,130,.55);--gg:#e6cf95;--gt:#efe8d8;--gs:#d0c8b6;--mincho:"Yu Mincho","Hiragino Mincho ProN","Noto Serif JP",serif;position:absolute;inset:0;z-index:40;background:#07080c;color:var(--gt);font:14px system-ui,-apple-system,'PingFang SC',sans-serif;-webkit-user-select:none;user-select:none;overflow:hidden;touch-action:none}
#town[hidden]{display:none!important}
#town canvas{position:absolute;left:0;top:0;width:100%;height:var(--tsh,100%)}
#town .tw{background:var(--gw);border:1.5px solid var(--gb);border-radius:8px;box-shadow:inset 0 0 0 1px rgba(255,255,255,.06),0 6px 22px rgba(0,0,0,.35);box-sizing:border-box;color:var(--gt)}
#town button{font:inherit;color:var(--gt);cursor:pointer}
/* 左上：村名・地点（同迷宫的层名窗） */
#town .t-head{position:absolute;z-index:3;left:24px;top:20px;width:500px;min-height:64px;padding:8px 18px;display:grid;grid-template-columns:minmax(0,1fr) auto;align-items:center;row-gap:1px;pointer-events:none}
#town .t-head small{font-size:12px;color:#d9c48f;letter-spacing:.1em}
#town .t-head .t-tag{grid-column:2;grid-row:1;color:var(--gs);letter-spacing:.2em}
#town .t-head b{grid-column:1/-1;grid-row:2;font-family:var(--mincho);font-size:20px;font-weight:700;line-height:1.3}
/* 右上：按钮栏＋菜单（同迷宫的 所持品／図鑑／物語 栏和 履歴） */
#town .t-btns{position:absolute;z-index:4;right:24px;top:20px;display:flex;gap:8px}
#town .t-bar{height:64px;padding:4px 6px;display:flex;gap:2px;align-items:center}
#town .t-bar button,#town .t-mb{height:52px;padding:0 12px;background:transparent;border:0;font-size:13px;border-radius:6px;position:relative;white-space:nowrap}
#town .t-mb{width:72px;height:64px;padding:0;background:var(--gw)}
#town .t-bar button:hover,#town .t-bar button:focus-visible{background:rgba(214,190,130,.14);outline:none}
#town .t-mb:hover,#town .t-mb:focus-visible{border-color:var(--gg);outline:none}
#town .t-badge{position:absolute;right:-2px;top:-2px;min-width:18px;height:18px;border-radius:9px;background:#c9584a;color:#fff;font:700 11px/18px system-ui,sans-serif;text-align:center;padding:0 4px;box-sizing:border-box}
/* 左下：状态窗（与迷宫同一个 HUD，由 game.js 生成） */
#town .t-hud .exp-hud{position:absolute;z-index:3;left:24px;bottom:20px;width:500px;height:96px;margin:0;padding:10px 16px 10px 10px;display:flex;align-items:center;gap:14px;background:var(--gw);border:1.5px solid var(--gb);border-radius:8px;box-shadow:inset 0 0 0 1px rgba(255,255,255,.06),0 6px 22px rgba(0,0,0,.35);box-sizing:border-box;color:var(--gt)}
#town .t-hud .exp-portrait{flex:none;width:72px;height:72px;border-radius:6px;border:1px solid var(--gb);overflow:hidden}
#town .t-hud .exp-vitals{flex:1 1 auto;min-width:0}
#town .t-hud .exp-attack{flex:none;border-left:1px solid rgba(214,190,130,.25);padding-left:14px;background:none}
#town .t-hud .exp-form{position:absolute;right:0;bottom:calc(100% + 10px);min-height:46px;padding:0 18px;background:var(--gw);border:1.5px solid var(--gg);color:var(--gt);border-radius:8px}
#town .t-hud .exp-form[hidden]{display:none}
/* 右下：操作说明（迷宫这里是「撤退」按钮） */
#town .t-keys{position:absolute;right:24px;bottom:20px;min-height:52px;padding:0 18px;font-size:13px;color:var(--gs);display:flex;align-items:center;gap:16px}
#town .t-keys b{color:var(--gg);font:600 12px system-ui,sans-serif;margin-right:3px}
#town .t-prompt{position:absolute;transform:translate(-50%,-100%);padding:5px 12px;font-size:15px;white-space:nowrap;display:flex;align-items:center;gap:8px;cursor:pointer}
#town .t-prompt i{font:700 11px system-ui,sans-serif;font-style:normal;color:#241a0a;background:linear-gradient(#e6cf95,#c9a865);border-radius:3px;padding:1px 5px}
#town .t-pad,#town .t-a,#town .t-under{display:none}
/* 菜单・出来事・行き先：与游戏里其他对话框同一个窗口（标题栏＋右上关闭钮） */
#town .t-modal{position:absolute;inset:0;background:rgba(5,9,14,.55);display:grid;place-items:center;z-index:5}
#town .t-panel{position:relative;padding:0;max-width:calc(100% - 40px);max-height:calc(100% - 40px);overflow:auto;background:rgba(12,18,28,.96);box-shadow:inset 0 0 0 1px rgba(255,255,255,.06),0 10px 40px rgba(0,0,0,.5)}
#town .t-panel h2{position:sticky;top:0;z-index:1;margin:0;padding:16px 74px 14px 20px;font-family:var(--mincho);font-size:22px;font-weight:500;letter-spacing:.08em;color:var(--gt);background:rgba(20,28,42,.98);border-bottom:1px solid rgba(214,190,130,.3)}
#town .t-panel>:not(h2):not(.t-close){margin:18px 20px 20px}
#town .t-close{position:absolute;right:14px;top:10px;z-index:2;display:grid;place-items:center;width:44px;height:44px;padding:0;font-size:26px;line-height:1;background:var(--gw);border:1.5px solid var(--gb);border-radius:8px;color:var(--gt)}
#town .t-close:hover{border-color:var(--gg)}
#town .t-cmds{display:grid;grid-template-columns:repeat(2,minmax(150px,1fr));gap:6px;min-width:340px}
#town .t-cmd{text-align:left;font-size:16px;background:rgba(255,255,255,.03);border:1px solid rgba(214,190,130,.25);border-radius:6px;padding:11px 16px}
#town .t-cmd:hover,#town .t-cmd:focus-visible{background:rgba(214,190,130,.14);border-color:var(--gg);outline:none}
#town .t-cmd:disabled{opacity:.4;cursor:default}
#town .t-list{display:flex;flex-direction:column;gap:10px;width:520px}
#town .t-list>p{margin:0;color:var(--gs);font-size:14px;line-height:1.7}
#town .t-item{border:1px solid rgba(214,190,130,.3);border-radius:8px;padding:12px 14px;background:rgba(255,255,255,.03);display:grid;grid-template-columns:1fr auto;gap:4px 14px;align-items:center}
#town .t-item h3{margin:0;font-family:var(--mincho);font-size:17px}
#town .t-item p{margin:0;font-size:13px;line-height:1.6;color:var(--gs);grid-column:1}
#town .t-item button,#town .t-go{grid-row:1/span 4;grid-column:2;font-size:15px;font-weight:700;color:#241a0a;background:linear-gradient(#e6cf95,#c9a865);border:1px solid #f1dfae;border-radius:6px;padding:10px 16px;white-space:nowrap}
#town .t-item button:disabled{background:#3a414b;border-color:#555d66;color:#aab;cursor:default}
#town .t-loc{display:flex;flex-wrap:wrap;gap:8px;width:520px}
#town .t-loc button{font-size:15px;background:rgba(255,255,255,.03);border:1px solid rgba(214,190,130,.3);border-radius:6px;padding:9px 14px}
#town .t-loc button:hover{border-color:var(--gg);background:rgba(214,190,130,.14)}
#town .t-log{max-height:50vh;overflow:auto;font-size:13px;line-height:1.7;color:var(--gs);width:520px}
/* 对话：与剧情文字窗相同 */
#town .t-talk{position:absolute;inset:0;z-index:6;cursor:pointer}
#town .t-talk .tw{position:absolute;left:24px;right:24px;bottom:20px;min-height:150px;padding:30px 34px 24px;font-size:17px;line-height:1.9;background:rgba(12,18,28,.9)}
#town .t-talk .tw::after{content:"▼";position:absolute;right:22px;bottom:12px;color:var(--gg);font-size:13px;animation:tnext 1s ease-in-out infinite}
@keyframes tnext{50%{transform:translateY(3px)}}
#town .t-hint{position:absolute;left:50%;top:96px;transform:translateX(-50%);font-size:14px;padding:8px 18px;pointer-events:none;transition:opacity .4s;white-space:nowrap}
#town .t-fade{position:absolute;inset:0;background:#000;opacity:0;pointer-events:none;transition:opacity .35s;z-index:8;display:grid;place-items:center;font-family:var(--mincho);font-size:28px;letter-spacing:.3em;color:var(--gg)}
#town .t-fade.on{opacity:1}
/* 手机：与迷宫手机版同一布局——上面层名窗，下面状态窗，最下一排按钮栏＋菜单 */
#town.phone .t-head{left:12px;right:12px;top:12px;width:auto;min-height:60px;padding:6px 14px}
#town.phone .t-head b{font-size:17px}
#town.phone .t-btns{left:12px;right:12px;top:auto;bottom:12px;z-index:4}
#town.phone .t-bar{flex:1 1 auto;min-width:0;height:56px;justify-content:space-around}
#town.phone .t-bar button{flex:1 1 0;min-width:0;padding:0 2px;font-size:11.5px;height:48px;white-space:normal;line-height:1.25}
#town.phone .t-mb{width:66px;height:56px;font-size:12px}
#town.phone .t-hud .exp-hud{left:12px;right:12px;width:auto;bottom:76px;height:86px;padding:8px 12px 8px 8px;gap:10px}
#town.phone .t-hud .exp-portrait{width:52px;height:52px}
#town.phone .t-keys{display:none}
#town.phone .t-under{display:block;position:absolute;left:0;right:0;bottom:0;top:var(--tsh);background:linear-gradient(#121a28,#0a0f18);border-top:1.5px solid var(--gb)}
#town.phone{--pad:clamp(84px,calc(var(--fh,780px) - var(--tsh,450px) - 196px),132px)}
#town.phone .t-pad{display:grid;position:absolute;left:16px;bottom:174px;width:var(--pad);height:var(--pad);grid-template:repeat(3,1fr)/repeat(3,1fr);gap:2px}
#town.phone .t-pad button{background:var(--gw);border:1.5px solid var(--gb);color:var(--gg);font-size:16px;border-radius:8px;touch-action:none;padding:0}
#town.phone .t-pad button.on{background:rgba(214,190,130,.22);border-color:var(--gg)}
#town.phone .t-a{display:block;position:absolute;right:20px;bottom:calc(174px + (var(--pad) - min(84px,var(--pad))) / 2);width:min(84px,var(--pad));height:min(84px,var(--pad));border-radius:50%;font-family:var(--mincho);font-weight:700;font-size:17px;color:#241a0a;background:linear-gradient(#e6cf95,#c9a865);border:1.5px solid #f1dfae;box-shadow:0 4px 14px rgba(0,0,0,.4);touch-action:none}
#town.phone .t-prompt i{display:none}
#town.phone .t-cmds{grid-template-columns:1fr 1fr;min-width:0;width:300px}
#town.phone .t-cmd{font-size:15px;padding:9px 10px}
#town.phone .t-list,#town.phone .t-loc,#town.phone .t-log{width:300px}
#town.phone .t-panel>:not(h2):not(.t-close){margin:14px}
#town.phone .t-panel h2{font-size:20px;padding:12px 64px 12px 14px}
#town.phone .t-close{right:10px;top:6px}
#town.phone .t-item{grid-template-columns:1fr}
#town.phone .t-item button{grid-row:auto;grid-column:1;justify-self:start;margin-top:6px}
#town.phone .t-talk .tw{left:12px;right:12px;bottom:12px;min-height:150px;font-size:15px;line-height:1.8;padding:26px 16px 22px}
#town.phone .t-hint{top:auto;bottom:calc(100% - var(--tsh) + 10px);font-size:12px;width:80%;text-align:center;white-space:normal}
#town.busy .t-pad,#town.busy .t-a,#town.busy .t-keys{visibility:hidden}
@media (prefers-reduced-motion:reduce){#town .t-fade{transition:none}#town .t-talk .tw::after{animation:none}}
#town .t-meet{display:flex;flex-direction:column;align-items:center;gap:6px;min-width:280px}
#town .t-meet img{max-height:min(46vh,340px);max-width:100%;border-radius:6px}
#town .t-meet p{margin:0}
#town .t-meet-stats{font-size:13px;opacity:.8}
#town .t-meet-row{display:flex;gap:10px;margin-top:8px}
#town .t-meet .t-go{position:static}`;
let encShown=null,root=null,cv=null,ctx=null,model=null,visible=false,raf=0,last=0,clock=0;
let FW=1280,FH=720,SH=720,S=.72,PHONE=false,DPR=1;
const IMG={};
function image(path){if(IMG[path])return IMG[path];const im=new Image();im.decoding='async';if(globalThis.GameAssets)GameAssets.image(im,path);else im.src=path;IMG[path]=im;return im;}
const ok=im=>im&&im.complete&&im.naturalWidth>0;
const h=(tag,cls,text)=>{const n=document.createElement(tag);if(cls)n.className=cls;if(text!=null)n.textContent=text;return n;};
let $={};
function build(){
 const st=h('style');st.textContent=CSS;document.head.append(st);
 root=h('div');root.id='town';root.hidden=true;
 cv=h('canvas');ctx=cv.getContext('2d');root.append(cv,h('div','t-under'));
 const place=h('div','t-head tw');place.append(h('small',null,'エルム村'),h('small','t-tag','安息の地'),$.sub=h('b',null,'広場'));
 // 按钮栏与迷宫右上的栏同样排列：迷宫有的 所持品／図鑑／物語 在村里也直接放出来，菜单放在迷宫「履歴」的位置
 const btns=h('div','t-btns'),bar=h('div','t-bar tw');$.ev=h('button',null,'出来事');$.badge=h('span','t-badge');$.ev.append($.badge);$.go=h('button',null,'行き先');bar.append($.ev,$.go);
 for(const k of ['所持品','図鑑','物語']){const b=h('button',null,k);b.onclick=()=>{const e=model&&model.menu.find(m=>m[0]===k);if(e&&!e[2])e[1]();};bar.append(b);}
 $.menu=h('button','t-mb tw','メニュー');btns.append(bar,$.menu);$.hud=h('div','t-hud');
 const keys=h('div','t-keys tw');keys.innerHTML='<span><b>←→</b> 歩く</span><span><b>↑↓</b> 奥・手前</span><span><b>クリック</b> そこへ歩く</span><span><b>Enter</b> 調べる・話す</span><span><b>Esc</b> メニュー</span>';
 const pad=h('div','t-pad');for(const [d,t,l] of [[null],['up','▲','奥へ'],[null],['left','◀','左へ'],[null],['right','▶','右へ'],[null],['down','▼','手前へ'],[null]]){if(!d){pad.append(h('span'));continue;}const b=h('button',null,t);b.dataset.d=d;b.setAttribute('aria-label',l);pad.append(b);}
 $.a=h('button','t-a','調べる');$.prompt=h('div','t-prompt tw');$.prompt.hidden=true;
 $.modal=h('div','t-modal');$.modal.hidden=true;$.panel=h('div','t-panel tw');$.modal.append($.panel);
 $.talk=h('div','t-talk');$.talk.hidden=true;$.talkBox=h('div','tw');$.talk.append($.talkBox);
 $.hint=h('div','t-hint tw');$.hint.hidden=true;$.fade=h('div','t-fade');
 root.append(place,$.hud,btns,keys,pad,$.a,$.prompt,$.modal,$.talk,$.hint,$.fade);
 (document.getElementById('appFrame')||document.body).append(root);
 $.ev.onclick=openEvents;$.go.onclick=openPlaces;$.menu.onclick=openMenu;
 $.modal.addEventListener('click',e=>{if(e.target===$.modal)closeModal();});
 $.talk.addEventListener('click',nextTalk);
 cv.addEventListener('pointerdown',onPointer);
 pad.querySelectorAll('button').forEach(b=>{const d=b.dataset.d;b.addEventListener('pointerdown',e=>{e.preventDefault();held.add(d);me.target=null;b.classList.add('on');});
  for(const t of ['pointerup','pointerleave','pointercancel'])b.addEventListener(t,()=>{held.delete(d);b.classList.remove('on');});});
 $.a.addEventListener('pointerdown',e=>{e.preventDefault();if(!$.talk.hidden)return nextTalk();interact(nearest());});
 $.prompt.addEventListener('pointerdown',e=>{e.stopPropagation();interact(nearest());});
 addEventListener('keydown',onKey);addEventListener('keyup',e=>{const k=KEYS[e.key.toLowerCase()];if(k)held.delete(k);});
 addEventListener('resize',fit);addEventListener('blur',()=>held.clear());
}
function fit(){if(!root)return;const cs=getComputedStyle(document.documentElement);
 FW=parseFloat(cs.getPropertyValue('--fw'))||innerWidth;FH=parseFloat(cs.getPropertyValue('--fh'))||innerHeight;const fs=parseFloat(cs.getPropertyValue('--fs'))||1;
 PHONE=document.documentElement.dataset.frame==='phone'||FW<FH;SH=PHONE?Math.round(FH*.58):FH;root.classList.toggle('phone',PHONE);root.style.setProperty('--tsh',SH+'px');CHAR_K=PHONE?1:1.26;
 DPR=Math.min(3,(devicePixelRatio||1)*fs);cv.width=Math.round(FW*DPR);cv.height=Math.round(SH*DPR);S=SH/VH;}

/* ---------- 状态 ---------- */
let cur='plaza',wasHidden=true,lastForm=null,shown=false;
const me={x:.42,f:.82,face:1,walk:0,moving:false,target:null,after:null};
const held=new Set();const SPEED=480;
const SW=k=>{const im=IMG[ROOT+SC[k].bg+'.webp'];return (ok(im)?im.naturalWidth/im.naturalHeight:SC[k].ar)*VH;};
const px=x=>x*SW(cur);
let busy=false,morph=null;
const mobState=MOBS.filter(m=>MOB_ART.includes(m.id)).map(m=>({...m,cx:m.x,dir:1,wait:Math.random()*2,talking:false}));
const mobsHere=()=>mobState.filter(m=>m.sc===cur);
function npcs(){if(!model)return [];return model.npcs.map(n=>{const [sc,x]=placeOf(n.place);return {...n,sc,x};});}
function heightScale(id){const cm=model?.heights?.[id]||MOBS.find(m=>m.id===id)?.cm;if(!cm)return 1;if(cm<40)return .36;return Math.max(.78,Math.min(1.08,Math.pow(cm/158,.6)));}
const flying=id=>FLY.includes(id)||(model?.heights?.[id]||158)<40;
function nearest(){let best=null,bd=1e9;const mx=px(me.x),sc=SC[cur];
 for(const n of npcs()){if(n.sc!==cur)continue;const d=Math.abs(px(n.x)-mx);if(d<190&&d<bd){bd=d;best={type:'npc',n,x:n.x,label:n.ready?(n.revealed?'話しかける':'気配を確かめる'):n.revealed?'話しかける':'気配を確かめる'};}}
 for(const p of sc.spots){const d=Math.abs(px(p.x)-mx);if(d<120&&d<bd){bd=d;best={type:p.kind,p,x:p.x,label:p.label};}}
 for(const m of mobsHere()){const d=Math.abs(px(m.cx)-mx);if(d<150&&d<bd){bd=d;best={type:'mob',m,x:m.cx,label:'話しかける'};}}
 for(const e of extras()){const d=Math.abs(px(e.x)-mx);if(d<120&&d<bd){bd=d;best={type:'extra',e,x:e.x,label:e.label};}}
 if(sc.exit){const d=Math.abs(px(sc.exit.x)-mx);if(d<120&&d<bd){bd=d;best={type:'exit',x:sc.exit.x,label:'外に出る'};}}
 return best;}
function extras(){return (model?.extras||[]).filter(e=>e.scene===cur);}

/* ---------- 场景切换与互动 ---------- */
function fadeTo(title,mid,after){$.fade.textContent=title||'';$.fade.classList.add('on');busy=true;
 setTimeout(()=>{mid&&mid();snapCam();setTimeout(()=>{$.fade.classList.remove('on');setTimeout(()=>{busy=false;after&&after();},250);},title?450:120);},380);}
function go(scene,x,f,face){fadeTo(SC[scene].out?'':SC[scene].name,()=>{cur=scene;me.x=x;const sc=SC[scene];me.f=Math.min(sc.feet[1],Math.max(sc.feet[0],f??me.f));if(face)me.face=face;me.target=null;held.clear();});}
function interact(it){if(!it||busy||!model)return;
 if(it.type==='npc'){const n=it.n;me.face=Math.sign(n.x-me.x)||me.face;
  if(n.ready){model.meet(n.id);return;}
  return talk([n.revealed?n.name+'がいる。……今は話しかけられないようだ。':'まだ姿を現さない気配がある。この地域を探索して確かめよう。',...n.conditions]);}
 if(it.type==='exit'){const [s,x]=SC[cur].exit.back;return go(s,x,.80,1);}
 if(it.type==='door'){const t=SC[it.p.to];return go(it.p.to,t.exit.x<.5?t.exit.x+.06:t.exit.x-.06,.80,t.exit.x<.5?1:-1);}
 if(it.type==='sign')return model.adventure();
 if(it.type==='board')return openEvents();
 if(it.type==='look')return talk([it.p.text]);
 if(it.type==='mob'){const m=it.m;me.face=Math.sign(m.cx-me.x)||me.face;m.talking=true;const own=m.talk&&model&&m.talk[model.form];return talk(own?[own]:m.lines,()=>{m.talking=false;});}
 if(it.type==='extra')return it.e.go();}
let talkQ=[],talkCb=null;
function talk(lines,cb){talkQ=lines.filter(Boolean);talkCb=cb||null;$.talk.hidden=false;busy=true;nextTalk();}
function nextTalk(){const l=talkQ.shift();if(l==null){$.talk.hidden=true;busy=false;const c=talkCb;talkCb=null;c&&c();return;}$.talkBox.textContent=l;}
function openModal(title,body){$.panel.replaceChildren();const x=h('button','t-close','×');x.setAttribute('aria-label','閉じる');x.onclick=closeModal;$.panel.append(x,h('h2',null,title),body);$.modal.hidden=false;busy=true;const f=$.panel.querySelector('button:not(.t-close):not(:disabled)');f&&f.focus();}
function closeModal(){$.modal.hidden=true;busy=false;}
function openMenu(){if(!model)return;const box=h('div','t-cmds');
 for(const [label,fn,dis] of model.menu){const b=h('button','t-cmd',label);b.disabled=!!dis;b.onclick=()=>{closeModal();fn();};box.append(b);}
 const lg=h('button','t-cmd','履歴');lg.onclick=()=>{const body=h('div','t-log');body.innerText=model.log()||'まだ何も記録されていない。';openModal('履歴',body);};box.append(lg);
 openModal('メニュー',box);}
function travel(sc,x){const inside=!SC[cur].out;
 if(sc===cur){walkTo(x,.79,true);return;}
 const toOut=SC[sc].out;const go2=()=>{const start=toOut?(OUT.indexOf(sc)>=OUT.indexOf(SC[cur].out?cur:SC[cur].exit.back[0])?Math.max(.06,x-.22):Math.min(.94,x+.22)):(SC[sc].exit.x<.5?SC[sc].exit.x+.06:SC[sc].exit.x-.06);go(sc,start,.82);setTimeout(()=>walkTo(x,.79,true),1000);};
 if(inside&&toOut===false){const [s,bx]=SC[cur].exit.back;go(s,bx,.8);setTimeout(go2,950);}else go2();}
function openEvents(){if(!model)return;const list=h('div','t-list');
 for(const n of npcs()){const it=h('section','t-item');it.append(h('h3',null,(n.revealed?n.name:'誰かの気配')+(n.place?'・'+n.place:'')),h('p',null,n.revealed?n.text:'まだ姿を現さない気配がある。この地域を探索して確かめよう。'));for(const c of n.conditions)it.append(h('p',null,c));
  const b=h('button',null,n.ready?'ここへ向かう':'まだ会えない');b.disabled=!n.ready;b.onclick=()=>{closeModal();travel(n.sc,Math.min(.95,n.x+.07));};it.append(b);list.append(it);}
 for(const t of model.hints)list.append(h('p',null,t));
 if(model.next){const it=h('section','t-item');it.append(h('h3',null,'次の探索'),h('p',null,model.next.name));const b=h('button',null,'向かう →');b.onclick=()=>{closeModal();model.next.go();};it.append(b);list.append(it);}
 for(const e of model.extras.filter(e=>!e.scene)){const it=h('section','t-item');it.append(h('h3',null,e.label));const b=h('button',null,'向かう →');b.onclick=()=>{closeModal();e.go();};it.append(b);list.append(it);}
 if(model.guide){const b=h('button','t-cmd','遊び方');b.onclick=()=>{closeModal();model.guide();};list.append(b);}
 if(!list.children.length)list.append(h('p',null,'今は何も起きていない。'));
 openModal('出来事',list);}
function openPlaces(){const L=[['gate',.17,'村の門'],['gate',.78,'冒険者ギルド'],['plaza',.23,'仕立屋'],['plaza',.45,'広場'],['plaza',.89,'礼拝堂'],['manor',.53,'屋敷'],['river',.16,'古い倉庫'],['river',.66,'水車小屋'],['river',.88,'村はずれの稽古場']];
 const ev=new Set(npcs().filter(n=>n.ready).map(n=>{const o=SC[n.sc].out?n.sc:SC[n.sc].exit.back[0];return o;}));
 const box=h('div','t-loc');for(const [sc,x,n] of L){const b=h('button',ev.has(sc)&&false?'ev':null,n);b.onclick=()=>{closeModal();travel(sc,x);};box.append(b);}
 openModal('行き先',box);}
function walkTo(x,f,auto){const sc=SC[cur];me.target={x:Math.max(.005,Math.min(.995,x)),f:Math.max(sc.feet[0],Math.min(sc.feet[1],f))};me.after=auto;}
function hint(text){$.hint.textContent=text;$.hint.hidden=false;$.hint.style.opacity=1;clearTimeout(hint.t);hint.t=setTimeout(()=>{$.hint.style.opacity=0;setTimeout(()=>{$.hint.hidden=true;},400);},4200);}

/* ---------- 输入 ---------- */
const KEYS={arrowup:'up',arrowdown:'down',arrowleft:'left',arrowright:'right',w:'up',s:'down',a:'left',d:'right'};
function blocked(){return !visible||!!document.querySelector('dialog[open]');}
function onKey(e){if(blocked())return;const t=e.target;if(t&&(t.tagName==='INPUT'||t.tagName==='TEXTAREA'))return;const k=KEYS[e.key.toLowerCase()];
 if(!$.talk.hidden){if(e.key==='Enter'||e.key===' '||e.key==='z'||e.key==='Z'){e.preventDefault();nextTalk();}return;}
 if(!$.modal.hidden){if(e.key==='Escape'){e.preventDefault();closeModal();}return;}
 if(k){e.preventDefault();held.add(k);me.target=null;}
 else if(e.key==='Enter'||e.key===' '||e.key==='z'||e.key==='Z'){e.preventDefault();interact(nearest());}
 else if(e.key==='Escape'){e.preventDefault();openMenu();}}
function onPointer(e){if(busy||blocked())return;const r=cv.getBoundingClientRect();const lx=(e.clientX-r.left)*FW/r.width,ly=(e.clientY-r.top)*SH/r.height;
 const wx=cam+lx/S,wy=ly/S/VH;const sc=SC[cur];
 const n=npcs().find(n=>n.sc===cur&&Math.abs(px(n.x)-wx)<70&&wy>NPC_F-.24&&wy<NPC_F+.03);
 if(n){walkTo(n.x+(me.x<n.x?-1:1)*110/SW(cur),.785,true);return;}
 // 点画面左右两端的箭头附近＝走到边上并切到相邻区域（用户 12/02：点过去不会自动切换）
 const edgeL=sc.left&&lx<90&&cam<=4,edgeR=sc.right&&lx>FW-90&&cam>=SW(cur)-FW/S-4;
 if(edgeL||edgeR){walkTo(edgeL?.005:.995,me.f,false);return;}
 walkTo(wx/SW(cur),wy<sc.feet[0]?.78:wy,wy<sc.feet[0]);}

/* ---------- 主循环 ---------- */
let cam=0;
function camTarget(){const vw=FW/S,w=SW(cur);return w<=vw?(w-vw)/2:Math.max(0,Math.min(w-vw,px(me.x)-vw/2));}
function snapCam(){cam=camTarget();}
function updateMobs(dt){for(const m of mobsHere()){if(m.x2==null||m.talking)continue;if(m.wait>0){m.wait-=dt;continue;}
 const sp=(m.cm<130?110:80)/SW(cur);m.cx+=m.dir*sp*dt;if(m.cx>=m.x2){m.cx=m.x2;m.dir=-1;m.wait=1+Math.random()*2.5;}if(m.cx<=m.x){m.cx=m.x;m.dir=1;m.wait=1+Math.random()*2.5;}}}
function update(dt){clock+=dt;updateMobs(dt);const sc=SC[cur];let vx=0,vf=0;
 if(morph){morph.t+=dt;if(morph.t>=1.5){morph=null;busy=false;}}
 if(!busy){if(held.has('left'))vx=-1;if(held.has('right'))vx=1;if(held.has('up'))vf=-1;if(held.has('down'))vf=1;
  if(me.target){const dx=(me.target.x-me.x)*SW(cur),df=me.target.f-me.f;
   if(Math.abs(dx)<8&&Math.abs(df)<.004){me.target=null;if(me.after){me.after=false;const it=nearest();if(it){me.face=Math.sign(it.x-me.x)||me.face;setTimeout(()=>interact(nearest()),100);}}}
   else{vx=Math.abs(dx)<8?0:Math.sign(dx);vf=Math.abs(df)<.004?0:Math.sign(df);}}
  let nx=me.x+vx*SPEED*dt/SW(cur);const nr=sc.narrow,inN=x=>nr&&x>nr[0]&&x<nr[1];
  let climb=false;if(inN(nx)&&me.f>nr[2]+.002){me.f=Math.max(nr[2],me.f-.45*dt);nx=me.x;climb=true;}
  me.x=nx;
  // 桥上脚落在桥面那一条线上；下桥时一步走回路面
  if(inN(me.x))me.f=nr[2];else if(climb){}else if(me.f<sc.feet[0])me.f=Math.min(sc.feet[0],me.f+.45*dt);else me.f=Math.max(sc.feet[0],Math.min(sc.feet[1],me.f+vf*.16*dt));
  if(me.target&&inN(me.target.x))me.target.f=Math.min(me.target.f,nr[2]);
  if(me.target&&Math.abs(me.target.x-me.x)*SW(cur)<SPEED*dt)me.x=me.target.x;
  if(me.x<.02&&vx<0){me.x=.015;held.clear();me.target=null;if(sc.left==='adventure')model&&model.adventure();else if(sc.left)go(sc.left[0],sc.left[1],null,-1);}
  if(me.x>.98&&vx>0){me.x=.985;if(sc.right){held.clear();me.target=null;go(sc.right[0],sc.right[1],null,1);}}
  me.x=Math.max(.01,Math.min(.99,me.x));}
 me.moving=!!(vx||vf)&&!busy;if(vx)me.face=vx;if(me.moving)me.walk+=dt;else me.walk=0;
 cam+=(camTarget()-cam)*Math.min(1,dt*8);
 if($.sub.textContent!==sc.name)$.sub.textContent=sc.name;
}
// 人物大小（用户 2026-12-05「战斗图就没这个问题」「你调一下看看」）：城镇和迷宫的人物一起放大到横版战斗画面的大小（×1.26），两边仍然一样大。手机竖屏的人物本来就比战斗画面大，不放大。
let CHAR_K=1.26;
function drawChar(id,x,f,face,walk,talking,front,dark){
 const sheet=WALK.includes(id)||MOB_ART.includes(id)?image(ROOT+'walk/'+id+'.webp'):null,drawn=ok(sheet);
 const sc=heightScale(id),fly=flying(id),sx=(px(x)-cam)*S,sy=f*VH*S,depth=(.94+(f-.74)/.16*.12)*sc*(fly&&drawn?1.15:1);const lift=fly?(sc<.5?120:drawn?0:18)*S+Math.sin(clock*3+x*7)*4*S:0;
 ctx.fillStyle='rgba(0,0,0,.3)';ctx.beginPath();ctx.ellipse(sx,sy,46*CHAR_K*S*depth*(fly?.7:1),10*CHAR_K*S*depth,0,0,7);ctx.fill();
 if(drawn){const rows=Math.round(sheet.naturalHeight/(sheet.naturalWidth/4*1.25))||2,cw=sheet.naturalWidth/4,ch=sheet.naturalHeight/rows;let col,row;const fr=front&&rows>=3;
  if(walk){row=0;col=Math.floor(walk*8)%4;}else{row=fr?2:1;col=talking?2+Math.floor(clock*4)%2:Math.floor(clock*1.6)%2;}if(fr)face=1;
  const hh=245*CHAR_K*depth*S,w=hh*cw/ch,base=hh*16/320;let src=sheet,sx0=col*cw,sy0=row*ch;
  if(dark>0){const oc=drawChar.oc||(drawChar.oc=h('canvas')),og=oc.getContext('2d');oc.width=cw;oc.height=ch;og.clearRect(0,0,cw,ch);og.drawImage(sheet,sx0,sy0,cw,ch,0,0,cw,ch);og.globalCompositeOperation='source-atop';og.fillStyle=`rgba(28,10,44,${dark})`;og.fillRect(0,0,cw,ch);og.globalCompositeOperation='source-over';src=oc;sx0=0;sy0=0;}
  ctx.save();ctx.translate(sx,sy+base-lift);if(face<0)ctx.scale(-1,1);ctx.drawImage(src,sx0,sy0,cw,ch,-w/2,-hh,w,hh);ctx.restore();return {sx,top:sy-lift-hh*.88};}
 if(MOB_ART.includes(id))return {sx,top:sy-200*S};// 路人没有战斗图，行走图读完前不画
 const im=image('assets/side-battle/forms/'+cap(id)+'.webp');if(!ok(im))return {sx,top:sy-200*S};
 const hh=200*CHAR_K*depth*S,w=im.naturalWidth*hh/im.naturalHeight,bob=walk?Math.abs(Math.sin(walk*12))*hh*.035:0;
 ctx.save();ctx.translate(sx,sy-bob-lift);if(walk)ctx.rotate(Math.sin(walk*12)*.03);if(face<0)ctx.scale(-1,1);if(dark>0)ctx.globalAlpha=1-dark*.6;ctx.drawImage(im,-w/2,-hh,w,hh);ctx.restore();return {sx,top:sy-lift-hh};}
function bubble(x,y,ch,col){const r=PHONE?11:14;ctx.fillStyle='#fff8e6';ctx.strokeStyle=col;ctx.lineWidth=2.5;ctx.beginPath();ctx.arc(x,y,r,0,7);ctx.fill();ctx.stroke();ctx.beginPath();ctx.moveTo(x-4,y+r-2);ctx.lineTo(x,y+r+6);ctx.lineTo(x+4,y+r-2);ctx.fill();ctx.fillStyle=col;ctx.font=`900 ${r+3}px system-ui,sans-serif`;ctx.textAlign='center';ctx.textBaseline='middle';ctx.fillText(ch,x,y+1);}
function morphDark(){if(!morph)return 0;const t=morph.t;return t<.5?t/.5:t<.75?1:Math.max(0,1-(t-.75)/.6);}
function drawMorph(r){if(!morph||!r)return;const t=morph.t,cx=r.sx,foot=me.f*VH*S,H=Math.max(60,foot-r.top),rise=Math.min(1,t/.55),spread=t>.62?Math.min(1,(t-.62)/.5):0;
 for(let i=0;i<6;i++){const ph=i/6*Math.PI*2;ctx.beginPath();for(let k=0;k<=24;k++){const u=k/24;if(u>rise)break;const a=ph+u*7+t*9,rr=(30+H*.18*(1-u*.4))*S*3*(1+spread*1.6);const x=cx+Math.cos(a)*rr*.33,y=foot-u*H*1.08-Math.sin(a)*rr*.06;k?ctx.lineTo(x,y):ctx.moveTo(x,y);}
  ctx.strokeStyle=`rgba(${i%2?'60,20,90':'20,6,30'},${.85*(1-spread)})`;ctx.lineWidth=(PHONE?4:7)*(1-spread*.5);ctx.lineCap='round';ctx.stroke();}
 ctx.fillStyle=`rgba(30,8,46,${.55*Math.min(1,t/.3)*(1-spread)})`;ctx.beginPath();ctx.ellipse(cx,foot,(70+40*rise)*S,(14+6*rise)*S,0,0,7);ctx.fill();
 const fx=image('assets/side-battle/fx/hit/'+morph.to+'.webp');if(ok(fx)&&t>.58&&t<1.2){const fr=Math.min(7,Math.floor((t-.58)/.62*8)),cw=fx.naturalWidth/4,ch=fx.naturalHeight/2,sz=H*1.5;ctx.globalAlpha=t>1.05?(1.2-t)/.15:1;ctx.drawImage(fx,(fr%4)*cw,Math.floor(fr/4)*ch,cw,ch,cx-sz/2,foot-H*.55-sz/2,sz,sz);ctx.globalAlpha=1;}
 if(t>.7&&model?.formName){ctx.globalAlpha=Math.min(1,(t-.7)/.2)*(t>1.3?(1.5-t)/.2:1);ctx.font=`700 ${PHONE?15:22}px "Yu Mincho","Hiragino Mincho ProN","Noto Serif JP",serif`;ctx.textAlign='center';ctx.fillStyle='#f3ead6';ctx.strokeStyle='rgba(20,8,30,.9)';ctx.lineWidth=4;ctx.strokeText(model.formName,cx,r.top-26);ctx.fillText(model.formName,cx,r.top-26);ctx.globalAlpha=1;}}
function render(){root.classList.toggle('busy',busy);ctx.setTransform(DPR,0,0,DPR,0,0);ctx.imageSmoothingEnabled=true;ctx.fillStyle='#0b0d14';ctx.fillRect(0,0,FW,SH);
 const bg=image(ROOT+SC[cur].bg+'.webp');if(ok(bg)){const k=bg.naturalHeight/VH,vw=FW/S,w=SW(cur);ctx.drawImage(bg,Math.max(0,cam)*k,0,Math.min(vw,w)*k,bg.naturalHeight,cam<0?-cam*S:0,0,Math.min(FW,w*S),SH);}
 const form=morph&&morph.t<.62?morph.from:model?.form||'alice',here=npcs().filter(n=>n.sc===cur);
 const L=here.filter(n=>n.revealed).map(n=>({f:NPC_F,d:()=>{n._r=drawChar(n.id,n.x,NPC_F,Math.sign(me.x-n.x)||1,0,false,true,0);}}));
 for(const m of mobsHere()){const moving=m.x2!=null&&!m.talking&&m.wait<=0;L.push({f:NPC_F-.001,d:()=>{m._r=drawChar(m.id,m.cx,NPC_F,moving?m.dir:(Math.sign(me.x-m.cx)||1),moving?clock:0,m.talking,!moving&&!m.talking,0);}});}
 L.push({f:me.f,d:()=>{me._r=drawChar(form,me.x,me.f,me.face,me.moving?me.walk:0,false,false,morphDark());}});
 L.sort((a,b)=>a.f-b.f).forEach(o=>o.d());drawMorph(me._r);
 ctx.textAlign='center';ctx.textBaseline='middle';
 for(const n of here){if(n.revealed&&n._r){if(n.ready)bubble(n._r.sx,n._r.top-16+Math.sin(clock*5)*3,'！','#e2604d');
   if(Math.abs(px(n.x)-px(me.x))<600){ctx.font=`600 ${PHONE?11:14}px "Yu Mincho","Hiragino Mincho ProN","Noto Serif JP",serif`;const w=ctx.measureText(n.name).width+14,y=NPC_F*VH*S+8;ctx.fillStyle='rgba(10,12,22,.75)';ctx.fillRect(n._r.sx-w/2,y,w,20);ctx.fillStyle='#f3ead6';ctx.fillText(n.name,n._r.sx,y+10.5);}}
  else if(!n.revealed){const sx=(px(n.x)-cam)*S,sy=NPC_F*VH*S;for(let i=0;i<8;i++){const q=(clock*.6+i/8)%1;ctx.fillStyle=`rgba(190,160,255,${.6*(1-q)})`;ctx.fillRect(sx-40+(i*13)%80,sy-q*150*S,4,4);}bubble(sx,sy-200*S+Math.sin(clock*3)*2,n.ready?'！':'？',n.ready?'#e2604d':'#8d6fd6');}}
 // 门上的标记：里面有能见的人
 for(const p of SC[cur].spots){if(p.kind!=='door')continue;const inside=npcs().filter(n=>n.sc===p.to);if(!inside.length)continue;const ready=inside.some(n=>n.ready);const sx=(px(p.x)-cam)*S,sy=.70*VH*S-250*S;bubble(sx,sy+Math.sin(clock*3)*2,ready?'！':'？',ready?'#e2604d':'#8d6fd6');}
 for(const e of extras()){const sx=(px(e.x)-cam)*S,sy=.70*VH*S-220*S;bubble(sx,sy+Math.sin(clock*3)*2,'？','#8d6fd6');}
 const sc=SC[cur];ctx.fillStyle=`rgba(255,230,160,${.55+.3*Math.sin(clock*4)})`;ctx.font=`700 ${PHONE?16:22}px system-ui`;
 if(sc.out){if(sc.left&&cam<=4)ctx.fillText(sc.left==='adventure'?'◀ 村の外へ':'◀',PHONE?46:70,.82*SH);if(sc.right&&cam>=SW(cur)-FW/S-4)ctx.fillText('▶',FW-(PHONE?18:30),.82*SH);}
 if(me.target){const sx=(px(me.target.x)-cam)*S,sy=me.target.f*VH*S;ctx.strokeStyle=`rgba(255,230,150,${.6+.4*Math.sin(clock*8)})`;ctx.lineWidth=2;ctx.beginPath();ctx.ellipse(sx,sy,22,7,0,0,7);ctx.stroke();}
 const vg=ctx.createRadialGradient(FW/2,SH/2,Math.min(FW,SH)*.4,FW/2,SH/2,Math.max(FW,SH)*.75);vg.addColorStop(0,'rgba(0,0,0,0)');vg.addColorStop(1,'rgba(0,0,0,.35)');ctx.fillStyle=vg;ctx.fillRect(0,0,FW,SH);
 const it=busy?null:nearest();if(it&&me._r){$.prompt.hidden=false;$.prompt.innerHTML='';$.prompt.append(h('i',null,'Enter'),document.createTextNode(it.label));$.prompt.style.left=me._r.sx+'px';$.prompt.style.top=(me._r.top-6)+'px';$.a.textContent=it.type==='npc'?'話す':'調べる';}else{$.prompt.hidden=true;$.a.textContent='調べる';}}
function frame(now){raf=0;if(!visible)return;const dt=Math.min(.05,(now-last)/1000||0);last=now;update(dt);render();raf=requestAnimationFrame(frame);}


/* ---------- 对外 ---------- */
// 村子和迷宫之间切换时，整个窗口框从黑里淡出（与村内切区同样的黑场），两边不会生硬地跳换
function curtain(){const fr=document.getElementById('appFrame')||document.body;let c=document.getElementById('sceneCurtain');
 if(!c){c=h('div');c.id='sceneCurtain';c.style.cssText='position:absolute;inset:0;z-index:60;background:#000;pointer-events:none;opacity:0';fr.append(c);}
 c.style.transition='none';c.style.opacity='1';void c.offsetWidth;c.style.transition='opacity .45s ease';c.style.opacity='0';}
function sync(m){
 if(!m){if(visible){visible=false;root.hidden=true;held.clear();busy=false;$.modal.hidden=true;$.talk.hidden=true;morph=null;curtain();}wasHidden=true;return;}
 if(!root)build();model=m;if(m.hud)m.hud($.hud);
 const n=npcs().filter(n=>n.ready).length;$.badge.textContent=n;$.badge.hidden=!n;
 if(!visible){visible=true;root.hidden=false;fit();if(shown)curtain();
  if(m.arrive==='adventure'||!shown){cur=shown?'gate':'plaza';me.x=shown?.06:.42;me.f=.82;me.face=1;}
  shown=true;held.clear();busy=false;me.target=null;snapCam();lastForm=m.form;last=performance.now();
  if(m.firstVisit)hint(PHONE?'画面を押すとそこへ歩く。人や扉の前で「調べる」。':'←→で歩く。人や扉の前でEnter。Escでメニュー。');
  if(!raf)raf=requestAnimationFrame(frame);}

 // 村民との出会い：剧情播完后，在町の上に「襲いかかる／戻る」の窓を出す（旧的相遇页面不再显示）
 const en=m.encounter;
 if(en&&encShown!==en.id){encShown=en.id;const box=h('div','t-meet'),im=new Image();im.alt=en.name;if(globalThis.GameAssets)GameAssets.image(im,en.src);else im.src=en.src;
  const go=h('button','t-go','襲いかかる');go.disabled=!en.canAttack;go.onclick=()=>{encShown=null;closeModal();en.attack();};
  const back=h('button','t-cmd','戻る');back.onclick=()=>{encShown=null;closeModal();en.back();};
  const row=h('div','t-meet-row');row.append(go,back);box.append(im,h('p',null,en.title),h('p','t-meet-stats',en.stats),row);
  openModal(en.name,box);$.panel.querySelector('.t-close').onclick=()=>{encShown=null;closeModal();en.back();};}
 else if(!en&&encShown){encShown=null;closeModal();}
 if(lastForm&&m.form!==lastForm&&!morph){morph={t:0,to:m.form,from:lastForm};busy=true;me.target=null;held.clear();}
 lastForm=m.form;}
return {paths,bgOf,sync,visible:()=>visible};
})();
