'use client';

import { useEffect, useLayoutEffect, useRef, useState, type KeyboardEvent } from 'react';
import { AlertTriangle, ArrowDownRight, ArrowRight, ArrowUp, Check, Pause, Play, Plus, RotateCcw } from 'lucide-react';
import { ExperienceFooterNav, type ExperienceProps } from '../ExperienceFooterNav';
import { getThemePreset } from '@/content/themes';
import { withBasePath } from '@/lib/basePath';
import './styles.css';

const chapters = [
  { id: 'overview', label: '全景与战果', short: '全景' },
  { id: 'context', label: '业务背景与痛点', short: '痛点' },
  { id: 'dossiers', label: '匿名实战档案', short: '档案' },
  { id: 'tech-seo', label: '官网技术优化', short: '技术' },
  { id: 'tradeoffs', label: '关键取舍与判断', short: '取舍' },
  { id: 'reflection', label: '角色边界与复盘', short: '复盘' },
];

const benchmarks = [
  ['7+', '出海品牌持续实战', '覆盖北美、德国、日本、韩国、巴西、秘鲁，跨 6 个语种与多品类长期交付。'],
  ['10.67%', '标杆单篇有效正向渗透', '单品牌 31 天 26,925 条实测追踪中，标杆官网篇上线 9 天打穿 5/5 核心问法（N=1,425，正向转化 79.6%）。'],
  ['0.89×', '同期全网第一外部竞品', '单篇被引强度位列目标词包全网 #2；负责模块上线被引率 76.9%（零负面），长尾标杆 18 天 316 引跨周零衰减。'],
  ['47.2%', 'B2B 官网 Gemini 首位', '连续多周居细分品类中国供应商官网第 1，并实现 Google AI 摘要单周 8 次破冰获引。'],
];

const markets = [
  {
    name: '北美', code: 'NORTH AMERICA', x: 177, y: 103,
    queries: [['en', 'How long can a battery run my fridge during an outage?']],
    intent: '家里停电，冰箱能撑多久？',
    site: '核对产品页标注的可用容量、输出功率和测试条件，确认抓取结果里也有这组参数。',
    channel: '官网说明续航适用条件，媒体比较同一负载下的表现，社区讨论停电时的真实用法。',
    signal: '在各引擎的停电备电回答里，分别查看推荐了谁、续航依据出自哪一页。',
  },
  {
    name: '欧洲德语', code: 'GERMANY', x: 378, y: 80,
    queries: [['de', 'Wie laut ist die Powerstation unter Last?']],
    intent: '电源带负载运行时，噪声有多大？',
    site: '核对德语规格页的噪声单位、负载和测量距离，检查参数表能否被抓取。',
    channel: '官网交代测试环境，媒体对照同工况实测结果，社区讨论夜间使用的体感。',
    signal: '对照不同引擎是否提到品牌，再看回答引用的页面能否支持具体的噪声描述。',
  },
  {
    name: '日韩', code: 'JAPAN / KOREA', x: 606, y: 108,
    queries: [['ja', '停電時に自動で切り替わりますか？'], ['ko', '정전 시 자동으로 전환되나요?']],
    intent: '停电时，电源会自动切换吗？',
    site: '确认日、韩站点能找到当地在售型号的说明书，逐项核对切换条件与适用设备。',
    channel: '官网说明功能边界和当地合规信息，媒体展示断电场景，社区回应设备兼容疑问。',
    signal: '分语种核查回答，尤其留意是否引用了其他市场型号的参数或说明书。',
  },
  {
    name: '拉美', code: 'BRAZIL / PERU', x: 242, y: 199,
    queries: [['pt-BR', 'Dá para ligar a geladeira nessa estação de energia?'], ['es-PE', '¿Puedo conectar mi refrigeradora a esta estación de energía?']],
    intent: '这款电源能带动我家的冰箱吗？',
    site: '分别检查巴西葡语站和秘鲁西语站的型号入口、输出电压与当地产品页的索引状态。',
    channel: '官网列出兼容范围，媒体交代测试机型和启动条件，社区沿用当地对家电的称呼。',
    signal: '分市场查看各引擎是否提及适配的型号，以及引用链接是否指向当地站点。',
  },
];

// Simplified Natural Earth land polygons (public domain, via world-atlas 110m).
// Preprojected to the plate below so no map library or network request is needed.
const coastline = [
  'M241 277 246 279 235 280 228 275 235 278 237 275Z',
  'M256 272 257 274 251 273Z',
  'M486 269 483 270 484 267Z',
  'M627 253 632 255 626 258Z',
  'M678 253 680 254 666 264 661 263Z',
  'M685 244 686 247 691 247 681 254 684 246 682 241Z',
  'M457 201 450 223 445 224 444 209 454 199Z',
  'M637 202 640 204 641 212 651 224 650 231 637 247 622 248 618 241 615 242 618 238 614 242 612 237 607 235 580 242 575 240 577 239 575 224 577 225 578 217 592 213 604 202 610 204 613 199 616 199 615 197 624 198 621 204 628 209 631 209 635 196Z',
  'M601 195 600 193 606 192Z',
  'M588 191 591 192 586 193Z',
  'M570 189 575 188 584 192 564 189 566 187Z',
  'M655 186 647 187 654 184Z',
  'M620 178 623 182 628 179 642 184 652 195 646 195 640 190 636 194 626 192 629 190 627 186 618 184 616 181 619 180 613 178Z',
  'M603 173 600 176 593 176 595 179 599 177 596 180 599 186 594 183 595 181 592 187 590 181 592 176Z',
  'M610 174 609 178 607 174 608 172Z',
  'M565 187 558 183 545 166 559 173 566 182Z',
  'M589 173 591 174 585 184 574 182 571 175 586 163 591 166Z',
  'M605 160 603 166 599 161 596 163 603 158Z',
  'M600 157 597 158 599 155Z',
  'M589 158 587 160 591 155Z',
  'M602 153 601 157 600 152Z',
  'M594 151 594 153 592 151Z',
  'M593 141 595 141 594 148 600 152 591 148Z',
  'M212 142 210 141 214 142Z',
  'M221 139 229 141 217 142Z',
  'M572 141 568 140 572 138Z',
  'M208 133 218 138 211 139 210 135 204 133 198 135 203 132Z',
  'M591 133 591 135 589 133 591 128Z',
  'M389 104 388 107 383 105Z',
  'M377 99 376 103 375 99Z',
  'M622 106 621 110 614 113 605 112 606 118 602 113 607 109 613 109 618 104 619 98Z',
  'M378 97 376 98 377 95Z',
  'M622 93 626 95 617 98 617 90Z',
  'M138 85 131 81 136 81Z',
  'M260 81 258 82 265 84 264 88 263 86 253 87 262 79Z',
  'M126 74 128 74 127 78Z',
  'M616 81 620 89 617 90 610 74Z',
  'M348 78 342 79 347 72 350 73Z',
  'M94 69 91 68 95 67Z',
  'M355 66 353 68 357 68 355 71 363 77 363 80 350 82 354 79 351 79 352 75 355 75 349 69Z',
  'M217 53 224 56 212 57Z',
  'M336 51 337 54 328 57 321 56 323 55 320 54 323 53 319 53Z',
  'M234 50 232 49 235 48Z',
  'M63 46 68 51 75 52 69 55 61 52 57 54 663 54 659 55 665 59 642 63 641 67 644 68 645 73 639 80 632 72 632 67 635 67 640 58 635 62 628 61 626 64 628 65 606 65 597 73 610 76 612 85 604 96 599 96 595 101 601 110 596 111 590 101 584 103 583 99 577 103 580 106 587 106 582 110 589 116 590 123 583 132 571 138 567 135 564 137 563 140 571 151 564 160 553 151 552 159 560 166 562 174 550 161 551 154 547 144 541 146 534 133 526 136 515 146 514 157 510 161 501 146 499 136 495 137 486 128 469 128 468 125 457 124 454 119 450 120 459 131 463 131 467 126 474 135 466 144 444 152 442 144 425 123 426 121 424 124 421 120 432 141 444 156 458 153 459 156 453 168 438 181 435 187 439 204 427 213 428 221 422 224 421 230 413 238 395 241 382 207 387 197 382 183 377 178 379 170 376 167 371 168 368 164 343 167 328 154 327 136 349 109 380 106 380 113 396 119 400 114 424 118 427 107 411 107 408 102 421 97 434 99 436 96 427 91 431 87 423 89 426 91 422 93 416 88 411 95 413 99 402 100 405 105 402 108 396 98 384 90 382 92 394 100 390 101 392 102 390 105 388 100 375 93 366 95 356 107 343 107 343 95 357 94 358 89 352 84 357 85 357 82 362 82 368 76 376 74 374 69 378 67 379 74 395 74 399 67 402 69 400 65 410 63 397 62 396 58 403 54 397 52 390 58 389 61 392 63 388 71 383 72 378 64 370 66 370 58 400 42 427 48 429 50 424 52 415 51 423 56 422 54 427 55 430 51 434 52 432 47 437 48 437 51 449 47 459 48 461 46 459 45 474 48 469 42 478 39 477 42 482 47 479 51 481 52 485 49 479 42 481 39 483 42 493 41 490 38 525 30 542 33 536 37 553 39 559 37 575 43 575 41 588 42 586 40 588 39 641 47 640 44 654 46Z',
  'M202 46 195 46 199 44Z',
  'M211 45 214 50 219 45 226 47 201 59 196 65 199 65 199 69 216 72 215 76 218 80 221 77 220 73 227 68 224 65 228 58 241 61 240 65 243 67 249 63 252 70 262 76 253 82 243 81 234 86 232 88 243 83 245 84 243 89 252 90 241 94 239 94 243 91 238 91 230 96 232 98 224 99 219 106 219 102 218 111 207 117 207 129 202 119 183 120 177 123 173 133 175 140 185 141 187 137 194 135 189 146 200 148 198 155 201 159 211 160 221 153 223 153 221 159 225 153 228 156 240 156 249 165 260 167 262 176 274 181 282 181 292 186 293 190 285 201 282 217 269 223 268 230 260 241 251 240 255 244 253 248 245 249 245 253 240 253 244 256 238 262 242 265 237 270 239 274 235 277 226 273 224 268 226 264 223 264 225 259 227 260 227 256 224 257 225 210 214 204 202 185 205 181 203 178 210 170 209 160 199 161 191 151 161 142 147 117 144 116 144 120 151 132 142 124 144 122 139 112 135 111 131 100 136 85 139 87 140 84 133 80 128 67 109 62 98 65 102 61 94 64 93 67 70 74 89 65 80 66 81 64 76 60 88 56 89 54 78 53 89 52 84 47 94 44 107 42 136 46 150 43 156 44 155 46 170 46 171 49 181 47 200 49 203 48 202 44 205 41Z',
  'M175 39 185 41 186 38 189 39 189 43 194 44 191 47 172 47 167 44 176 44 165 41Z',
  'M220 38 221 40 227 37 229 41 234 39 242 41 248 44 249 46 246 47 257 50 252 54 246 51 250 55 249 58 244 56 247 60 234 54 227 55 236 53 239 49 230 44 213 43 215 42 213 40 222 37Z',
  'M198 37 203 37 201 39 203 40 199 42 194 40Z',
  'M209 39 205 41 206 37 214 37Z',
  'M163 42 155 41 159 36 174 38Z',
  'M592 34 579 35 579 33Z',
  'M204 32 203 35 196 34Z',
  'M188 33 191 34 172 35 177 32Z',
  'M454 43 444 41 449 35 469 32 454 36 450 40Z',
  'M210 31 232 35 216 36 206 32Z',
  'M203 29 195 29 197 28 195 27Z',
  'M525 29 517 30 518 27Z',
  'M388 26 394 28 385 32 376 26Z',
  'M400 25 403 25 400 27 387 25Z',
  'M517 28 502 25 508 23Z',
  'M224 26 226 27 214 29 215 27 210 25 217 23Z',
  'M255 20 265 21 240 27 242 28 234 31 237 32 218 32 222 29 226 30 222 29 227 27 225 25 233 25 219 22Z',
  'M319 19 328 20 311 21 341 23 329 25 332 25 329 28 331 31 326 32 329 36 320 40 324 43 317 44 323 44 293 53 285 63 277 62 270 52 272 47 276 46 270 44 276 43 270 42 266 34 251 33 247 31 255 31 245 29 257 27 254 25 264 22Z',
].join('');

function Masthead() {
  return (
    <header className="gg-head">
      <div className="gg-edition gg-micro">
        <span>INTERNATIONAL EDITION <b>·</b> 海外 GEO 增长深度实战特刊</span>
        <a href="#dossiers" aria-label="跳至实战档案">实战档案 <ArrowDownRight size={15} aria-hidden /></a>
      </div>
      <div className="gg-mast">
        <div className="gg-name" lang="en">
          Global{' '}
          <svg viewBox="-60 -60 120 120" fill="none" stroke="currentColor" strokeWidth="1.5" aria-hidden>
            <g transform="rotate(24)">
              <circle r="52" />
              <ellipse rx="38" ry="52" />
              <ellipse rx="16" ry="52" />
              <path d="M-52 0H52 M-47 -22Q0 -13 47 -22 M-47 22Q0 13 47 22 M-34 -39Q0 -31 34 -39 M-34 39Q0 31 34 39" />
            </g>
            <path d="M-48 9C-96 70 79 -3 55 -22L49 -24" strokeWidth="2.6" />
            <circle cx="39" cy="7" r="5" fill="currentColor" stroke="none" />
          </svg>
          <em>Growth</em>
        </div>
        <div className="gg-issue gg-micro">ISSUE <strong>01</strong></div>
      </div>
    </header>
  );
}

function Atlas({ selected, onSelect }: { selected: number; onSelect: (index: number) => void }) {
  const [paused, setPaused] = useState(false);
  const [reduced, setReduced] = useState(false);
  useEffect(() => {
    const preference = window.matchMedia('(prefers-reduced-motion: reduce)');
    const sync = () => setReduced(preference.matches);
    sync();
    preference.addEventListener('change', sync);
    return () => preference.removeEventListener('change', sync);
  }, []);

  const current = markets[selected]!;
  const stopped = paused || reduced;
  return (
    <figure className="gg-atlas" data-paused={stopped}>
      <div className="gg-atlas-heading gg-micro">
        <span>FIG. 01 <b>/</b> 全球市场信号图</span>
        <a href="#market-notes">查看解读 <ArrowDownRight size={13} aria-hidden /></a>
        <button type="button" onClick={() => setPaused(!paused)} disabled={reduced}
          aria-label={reduced ? '已按系统设置关闭动画' : paused ? '播放信号动画' : '暂停信号动画'}>
          {stopped ? <Play size={12} fill="currentColor" aria-hidden /> : <Pause size={12} fill="currentColor" aria-hidden />}
          {reduced ? '静态' : paused ? '播放' : '暂停'}
        </button>
      </div>
      <div className="gg-map" role="group" aria-label="选择市场，查看当地提问示例">
        <svg viewBox="0 0 720 300" aria-hidden>
          <defs>
            <pattern id="gg-land" width="4.4" height="4.4" patternUnits="userSpaceOnUse">
              <circle cx="2.2" cy="2.2" r="1.64" fill="#39847b" />
            </pattern>
          </defs>
          <g fill="none" stroke="#286c61" strokeWidth=".6" opacity=".22">
            {[30, 78, 126, 174, 222, 270].map(y => <path key={y} d={`M12 ${y}H708`} strokeDasharray="2 4" />)}
            {[-3,-2,-1,0,1,2,3].map(n => (
              <path key={n} d={`M${360 + n * 84} 8Q${360 + n * 113} 143 ${360 + n * 93} 292`} />
            ))}
          </g>
          <path d={coastline} fill="url(#gg-land)" fillRule="evenodd" />
          <g fill="none" stroke="currentColor">
            {markets.map(({ x, y, name }, i) => {
              if (selected === i) return null;
              const lift = Math.abs(current.x - x) * .31 + 38;
              const d = `M${current.x} ${current.y} Q${(current.x + x) / 2} ${Math.min(current.y, y) - lift} ${x} ${y}`;
              return (
                <g key={name}>
                  <path d={d} strokeWidth="1.8" />
                  <path d={d} pathLength="100" className="gg-signal" strokeLinecap="round" strokeWidth="5" />
                </g>
              );
            })}
            <circle cx={current.x} cy={current.y} r="18" className="gg-wave" />
          </g>
        </svg>
        {markets.map(({ name, x, y }, i) => (
          <button type="button" key={name} style={{ left: `${x / 7.2}%`, top: `${y / 3}%` }}
            aria-pressed={selected === i} onClick={() => onSelect(i)}>
            <span>{name}</span>
          </button>
        ))}
      </div>
      <figcaption aria-live="polite">
        <span className="gg-micro">{current.code}<small>本地提问示例</small></span>
        <div>{current.queries.map(([lang, query]) => <p key={lang} lang={lang}>{query}</p>)}</div>
      </figcaption>
    </figure>
  );
}

function Benchmarks() {
  return (
    <dl className="gg-bench" aria-label="四项实战数据">
      {benchmarks.map(([value, label, detail]) => (
        <div key={label}>
          <dt>{label}</dt>
          <dd>{value}</dd>
          <dd>{detail}</dd>
        </div>
      ))}
    </dl>
  );
}

function ChapterRail() {
  const [active, setActive] = useState('overview');
  useEffect(() => {
    const sections = chapters.map(({ id }) => document.getElementById(id)!);
    let observer: IntersectionObserver;
    // Keep the reading line relative to viewport height. Percentage root margins
    // would be relative to viewport width, including in portrait orientation.
    const observe = () => {
      observer?.disconnect();
      const line = Math.max(160, Math.round(window.innerHeight * .3));
      const update = () => {
        const current = sections.filter(section => section.getBoundingClientRect().top <= line);
        setActive(current.at(-1)?.id ?? 'overview');
      };
      observer = new IntersectionObserver(update, {
        rootMargin: `-${line - 1}px 0px ${line - window.innerHeight}px 0px`,
      });
      sections.forEach(section => observer.observe(section));
      update();
    };
    observe();
    window.addEventListener('resize', observe);
    return () => {
      observer.disconnect();
      window.removeEventListener('resize', observe);
    };
  }, []);
  return (
    <nav className="gg-rail" aria-label="特刊章节">
      <p className="gg-micro">CONTENTS <span>目录</span></p>
      {chapters.map(({ id, label, short }, index) => (
        <a key={id} href={`#${id}`} aria-label={`0${index + 1} ${label}`}
          aria-current={active === id ? 'location' : undefined}>
          <span>0{index + 1}</span>
          <b>{label}</b><b>{short}</b>
          <ArrowRight size={15} aria-hidden />
        </a>
      ))}
    </nav>
  );
}

function MarketNotes({ selected, onSelect }: { selected: number; onSelect: (index: number) => void }) {
  const market = markets[selected]!;
  const [dir, setDir] = useState<1 | -1>(1);
  const groupRef = useRef<HTMLDivElement>(null);
  const [bar, setBar] = useState<{ x: number; w: number; ready: boolean }>({ x: 0, w: 0, ready: false });

  useLayoutEffect(() => {
    const group = groupRef.current;
    if (!group) return;
    const measure = () => {
      const btn = group.querySelectorAll<HTMLButtonElement>('button')[selected];
      if (!btn) return;
      setBar({ x: btn.offsetLeft, w: btn.offsetWidth, ready: true });
    };
    measure();
    const ro = new ResizeObserver(measure);
    ro.observe(group);
    return () => ro.disconnect();
  }, [selected]);

  const pick = (i: number) => {
    if (i === selected) return;
    setDir(i > selected ? 1 : -1);
    onSelect(i);
  };

  return (
    <div className="gg-notes" id="market-notes">
      <div className="gg-note-head">
        <p className="gg-micro">01 / MARKET NOTES　市场观察</p>
        <div ref={groupRef} className="gg-seg-group" role="group" aria-label="切换市场观察">
          <span
            aria-hidden="true"
            className="gg-seg-line"
            style={{ opacity: bar.ready ? 1 : 0, width: bar.w, transform: `translate3d(${bar.x}px, 0, 0)` }}
          />
          {markets.map(({ name }, i) => (
            <button type="button" key={name} aria-pressed={selected === i} onClick={() => pick(i)}>{name}</button>
          ))}
        </div>
      </div>
      <div key={`market-${selected}`} className="gg-glide-panel" data-dir={dir > 0 ? 'next' : 'prev'} aria-live="polite">
        <h2>“{market.intent}”</h2>
        <div className="gg-three">
          {[['官网技术底座', market.site], ['多渠道原生内容', market.channel], ['多引擎可见度', market.signal]].map(([title, copy]) => (
            <div key={title}><h3>{title}</h3><p>{copy}</p></div>
          ))}
        </div>
      </div>
      <p className="gg-note">以上为户外电源的本地化示例。项目实测结果见第三章「匿名实战档案」。</p>
    </div>
  );
}

const problems = [
  {
    title: '品牌写了很多，为什么没进候选名单？',
    subtitle: '传统 SEO 惯性',
    copy: '刚做海外 GEO 时，最容易沿用熟悉的发稿节奏。把品类词放进标题，再写一篇只讲自家优势的通稿。可用户问的是「预算相近，哪一款更适合我？」稿子里没有可比较的条件，也没说产品在什么情况下不适用。',
    finding: '模型合成选购建议时，需要有出处的事实。官网、媒体和社区对同一款产品的描述能否相互印证，比关键词出现几次更值得查。',
  },
  {
    title: '翻译得很准确，为什么当地人搜不到？',
    subtitle: '跨语种本地化',
    copy: '同一台电源，北美用户可能从停电备电问起，德国用户会追问实测条件。欧美项目里常遇到横向评测与社区口碑，日韩项目还得把具体使用场景、当地型号和合规细节说透。即使都在拉美，巴西和秘鲁用户描述家电的词也不同。',
    finding: '直译保留了中文稿的叙述顺序，却常常丢掉当地人会搜的长尾问法。我的起点是当地用户怎么描述麻烦，再核对产品能否解决它。',
  },
  {
    title: '今天被推荐了一次，明天还会出现吗？',
    subtitle: '单次截图的局限',
    copy: '同一个问题再问一次，模型就可能换一批推荐。挑一张品牌出现的截图，既看不出它在多少次回答里缺席，也无法解释是哪篇文章提供了依据。',
    finding: '我还得沿引用链接查回线上页面。媒体改了标题，核心检索词可能随之消失。文章即使能打开，也可能还没被索引。这些问题在发布记录里都看不出来。',
  },
];

function Context() {
  return (
    <section id="context" className="gg-act">
      <p className="gg-micro">02 / FIELD NOTES</p>
      <h2>业务背景与痛点</h2>
      <p className="gg-intro">一篇稿子从编辑手里到用户眼前，要经过发布平台、搜索索引和生成式回答。每走一步，都可能丢掉一部分信息。</p>
      {problems.map(({ title, subtitle, copy, finding }, i) => (
        <div className="gg-problem" key={title}>
          <div><span className="gg-micro">痛点 0{i + 1}　/　{subtitle}</span><h3>{title}</h3></div>
          <div><p>{copy}</p><p>{finding}</p></div>
        </div>
      ))}
    </section>
  );
}

interface ArchetypeSample {
  id: string;
  code: string;
  name: string;
  tag: string;
  window: string;
  penetration: string;
  entryRate: number;
  conversionRate: number;
  flowText: string;
  vsTop1: string;
  promptScope: string;
  radius: number;
  tone: 'hero' | 'longtail' | 'pr' | 'antipattern';
  conclusion: string;
}

const archetypeSamples: ArchetypeSample[] = [
  {
    id: 'sample-a',
    code: '样本 A',
    name: '官网标杆 A',
    tag: '多竞品决策榜',
    window: '上线 9 天',
    penetration: '10.67%',
    entryRate: 13.4,
    conversionRate: 79.6,
    flowText: '13.4% → 79.6%',
    vsTop1: '0.89×（#2）',
    promptScope: '打穿 5/5 问法',
    radius: 22,
    tone: 'hero',
    conclusion: '广词标题 + 结构化选型矩阵，9 天打穿 5/5 全问法，爆发力登顶。',
  },
  {
    id: 'sample-b',
    code: '样本 B',
    name: '官网长尾 B',
    tag: '垂直人群榜',
    window: '上线 18 天',
    penetration: '5.29%',
    entryRate: 7.3,
    conversionRate: 72.9,
    flowText: '7.3% → 72.9%',
    vsTop1: '0.46×（#4）',
    promptScope: '覆盖 5/5 问法',
    radius: 19,
    tone: 'longtail',
    conclusion: '上下半月引用零衰减（159→157，全月 316 引），验证官网深文的长尾压舱石价值。',
  },
  {
    id: 'sample-c',
    code: '样本 C',
    name: '外媒 PR 样本 C',
    tag: '宽泛对比稿',
    window: '上线 24 天',
    penetration: '1.75%',
    entryRate: 2.33,
    conversionRate: 75.0,
    flowText: '跨 17/25 题',
    vsTop1: '0.15×',
    promptScope: '跨站 17/25 题',
    radius: 16,
    tone: 'pr',
    conclusion: '高权重媒体擅长首周跨主题爆发（全站有效渗透 1.24%），但第 3 周起出现明显新鲜度衰减。',
  },
  {
    id: 'sample-d',
    code: '样本 D',
    name: '诊断反例 D',
    tag: '高引低转稿',
    window: '上线 18 天',
    penetration: '0.66%',
    entryRate: 2.31,
    conversionRate: 28.6,
    flowText: '2.3% → 28.6%',
    vsTop1: '0.20×',
    promptScope: '仅覆 2/5 问法',
    radius: 12,
    tone: 'antipattern',
    conclusion: '典型“引而不提”：进了参考池但正文竞品过强，据此直接锁定改稿优先级。',
  },
];

const normalizedKpis = [
  { value: '10.67%', label: '目标主题有效正向渗透率', meta: '标杆单篇上线 9 天 · N=1,425 实测 AI 回答' },
  { value: '0.89×', label: '相对同期外部榜首竞品', meta: '位列该主题全网 #2 · 打穿 5/5 核心问法' },
  { value: '79.6%', label: '进池即正向推荐转化率', meta: '个人负责模块全月被引率 76.9% · 零负向露出' },
];

function AttributionCaseStudy() {
  const [activeId, setActiveId] = useState<string>('sample-a');
  const activeSample = archetypeSamples.find((s) => s.id === activeId) ?? archetypeSamples[0]!;

  // Map entryRate (0..16%) to SVG X (58..438), conversionRate (0..100%) to SVG Y (228..38)
  const mapX = (entry: number) => 58 + (Math.min(16, Math.max(0, entry)) / 16) * 380;
  const mapY = (conv: number) => 228 - (Math.min(100, Math.max(0, conv)) / 100) * 190;

  return (
    <div className="gg-attr">
      <div className="gg-attr-intro">
        <div>
          <span className="gg-micro">跨项目无量纲归因 · 31 天全量实测（26,925 条）</span>
          <h3>北美出海服装品牌 · 有效正向渗透实证</h3>
          <p>
            在多品牌 GEO 交付复盘中，直接对比“单篇被引多少次”会产生严重错觉：不同项目的日均爬取量、词包宽窄、文章上线天数与行业竞争烈度完全不同。为此我建立了一套跨项目无量纲评测框架，在统一上线窗口内拆解单篇真实战力，并以<strong>同期同主题全网第一外部竞品文章</strong>作为行业难度基准。
          </p>
        </div>
        <div className="gg-formula-card" aria-label="有效正向渗透率定义公式">
          <span className="gg-micro">NORMALIZED METRIC · 无量纲核心公式</span>
          <div className="gg-formula-eq">
            <strong>有效正向渗透率</strong>
            <span>=</span>
            <em>目标主题进池率</em>
            <span>×</span>
            <em>正向推荐转化率</em>
          </div>
          <p>辅以「vs 同期外部 #1 竞品倍数」消除行业难度偏差，并配对 9 天爆发篇与 18 天长尾篇排除新文脉冲。</p>
        </div>
      </div>

      <dl className="gg-kpi-strip" aria-label="标杆品牌归一化核心指标">
        {normalizedKpis.map((kpi) => (
          <div key={kpi.label}>
            <dt>{kpi.label}</dt>
            <dd className="gg-kpi-val">{kpi.value}</dd>
            <dd className="gg-kpi-meta">{kpi.meta}</dd>
          </div>
        ))}
      </dl>

      <div className="gg-scatter-grid">
        <figure className="gg-scatter-fig">
          <div className="gg-scatter-head gg-micro">
            <span>FIG. 02 <b>/</b> 四类原型 2×2 象限</span>
            <span>气泡 = Prompt 广度</span>
          </div>
          <svg
            viewBox="0 0 470 268"
            className="gg-scatter-svg"
            role="img"
            aria-label="四类脱敏内容原型散点图：横轴为目标主题进池率，纵轴为进池后正向推荐转化率"
          >
            {/* Quadrant shading */}
            <rect x="200.5" y="38" width="237.5" height="95" fill="rgba(8, 109, 99, 0.065)" />
            <rect x="58" y="133" width="380" height="95" fill="rgba(185, 56, 44, 0.035)" />

            {/* Grid lines */}
            {[0, 25, 50, 75, 100].map((v) => {
              const y = mapY(v);
              return (
                <g key={`y-${v}`}>
                  <line
                    x1="58"
                    y1={y}
                    x2="438"
                    y2={y}
                    stroke={v === 50 ? '#6d8a83' : '#ccd7d3'}
                    strokeDasharray={v === 50 ? '4 4' : undefined}
                    strokeWidth={v === 0 ? 1.2 : 0.8}
                  />
                  <text x="48" y={y + 4} textAnchor="end" className="gg-axis-tick">{v}%</text>
                </g>
              );
            })}
            {[0, 4, 8, 12, 16].map((v) => {
              const x = mapX(v);
              return (
                <g key={`x-${v}`}>
                  <line
                    x1={x}
                    y1="38"
                    x2={x}
                    y2="228"
                    stroke="#d8e1de"
                    strokeWidth={v === 0 ? 1.2 : 0.8}
                  />
                  <text x={x} y="245" textAnchor="middle" className="gg-axis-tick">{v}%</text>
                </g>
              );
            })}
            <line x1={mapX(6)} y1="38" x2={mapX(6)} y2="228" stroke="#6d8a83" strokeDasharray="4 4" strokeWidth="0.9" />

            {/* Quadrant annotations (clear of every bubble & halo) */}
            <text x="208" y="30" textAnchor="start" className="gg-quad-label gg-quad-hero">高进池 · 高转化（王牌主力区）</text>
            <text x="64" y="30" textAnchor="start" className="gg-quad-label">外溢 / 起量区</text>
            <text x="432" y="220" textAnchor="end" className="gg-quad-label gg-quad-warn">高引低转诊断区（引而不提）</text>

            {/* Axis titles */}
            <text x="248" y="263" textAnchor="middle" className="gg-axis-title">目标主题进池率（同窗口 AI 回答占比）→</text>
            <text x="16" y="133" textAnchor="middle" transform="rotate(-90 16 133)" className="gg-axis-title">正向推荐转化率 →</text>

            {/* Active coordinate crosshairs */}
            <line
              x1={mapX(activeSample.entryRate)}
              y1="38"
              x2={mapX(activeSample.entryRate)}
              y2="228"
              className="gg-crosshair"
            />
            <line
              x1="58"
              y1={mapY(activeSample.conversionRate)}
              x2="438"
              y2={mapY(activeSample.conversionRate)}
              className="gg-crosshair"
            />

            {/* Interactive archetype bubbles */}
            {archetypeSamples.map((sample) => {
              const cx = mapX(sample.entryRate);
              const cy = mapY(sample.conversionRate);
              const isSelected = sample.id === activeId;
              const labelY = sample.id === 'sample-c' ? cy - sample.radius - 7 : cy + sample.radius + 13;
              return (
                <g
                  key={sample.id}
                  className={`gg-bubble-node gg-tone-${sample.tone}`}
                  data-selected={isSelected}
                  role="button"
                  tabIndex={0}
                  aria-label={`${sample.name}：${sample.penetration} 有效正向渗透率，${sample.vsTop1}`}
                  aria-pressed={isSelected}
                  onClick={() => setActiveId(sample.id)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' || e.key === ' ') {
                      e.preventDefault();
                      setActiveId(sample.id);
                    }
                  }}
                >
                  {isSelected && <circle cx={cx} cy={cy} r={sample.radius + 6} className="gg-bubble-halo" />}
                  <circle cx={cx} cy={cy} r={sample.radius} className="gg-bubble-disc" />
                  <text x={cx} y={cy + 3.5} textAnchor="middle" className="gg-bubble-code">
                    {sample.code.replace('样本 ', '')}
                  </text>
                  <text x={cx} y={labelY} textAnchor="middle" className="gg-bubble-caption">
                    {sample.code} · {sample.penetration}
                  </text>
                </g>
              );
            })}
          </svg>
          <figcaption className="gg-scatter-caption" aria-live="polite">
            <span className="gg-micro">当前选中 · {activeSample.name}（{activeSample.tag}）</span>
            <p>
              <strong>{activeSample.penetration}</strong> 有效渗透 · {activeSample.window} · 对标外部 #1 <strong>{activeSample.vsTop1}</strong> — {activeSample.conclusion}
            </p>
          </figcaption>
        </figure>

        <div className="gg-archetype-table-wrap">
          <p className="gg-micro gg-table-kicker">CLICK ROW TO INSPECT · 四类脱敏原型对照（点击联动象限图）</p>
          <div className="gg-archetype-list" role="group" aria-label="四类脱敏原型对照">
            {archetypeSamples.map((sample) => {
              const isSelected = sample.id === activeId;
              return (
                <button
                  key={sample.id}
                  type="button"
                  className={`gg-archetype-row gg-row-${sample.tone}`}
                  aria-pressed={isSelected}
                  onClick={() => setActiveId(sample.id)}
                >
                  <div className="gg-archetype-top">
                    <span className="gg-archetype-name">
                      <b>{sample.name}</b>
                      <small>{sample.tag} · {sample.window}</small>
                    </span>
                    <span className="gg-archetype-metrics">
                      <strong>{sample.penetration}</strong>
                      <em>{sample.vsTop1}</em>
                    </span>
                  </div>
                  <div className="gg-archetype-sub">
                    <span>进池→转化：{sample.flowText}</span>
                    <span>{sample.promptScope}</span>
                  </div>
                  <p className="gg-archetype-why">{sample.conclusion}</p>
                </button>
              );
            })}
          </div>
        </div>
      </div>

      <div className="gg-finding">
        <h4>从“看总次数猜效果”升级为可复盘的工程闭环</h4>
        <p>
          这套体系把 GEO 内容优化拆成了三个独立可调的杠杆：用<strong>进池率</strong>校准选题、标题与渠道分发，用<strong>正向转化率</strong>校准正文对比结构与品牌占位，用<strong>相对外部榜首倍数</strong>校准不同赛道的真实天花板；同时把「9 天爆发（样本 A）」与「18 天零衰减（样本 B）」成对验收，彻底排除了新文脉冲与幸存者偏差。
        </p>
      </div>
    </div>
  );
}

const dossiers = [
  {
    tab: '消费定制',
    title: '北美出海服装品牌',
    customView: true as const,
  },
  {
    tab: 'B2B 制造', title: '出海 B2B 制造品牌', focus: '官网重构破冰与品类登顶',
    background: '早期官网更像静态产品目录，海外采购商能翻到型号，却缺少按工况选型的依据。我们在前期内容铺垫的基础上，集中推进产品页与采购决策内容协同升级。',
    work: <>推动 <strong>11 个核心产品页</strong>完成结构化重构，并跟进 <strong>6 篇深度采购指南</strong>陆续上线验收。优化落地后官网在 Google AI 摘要单周斩获 <strong>8 次破冰引用</strong>（单日峰值 6 次），在 Gemini 连续 5 天实测提及率升至 <strong>47.2%</strong>，连续多周稳居该细分品类中国供应商官网第 1 位。</>,
    stat: '47.2%', unit: 'Gemini 提及率 · 细分品类中国官网首位',
    chart: 'Google AI 摘要 · 官网破冰引用表现',
    bars: [
      { label: '单周累计引用', value: '8 次', size: 100 },
      { label: '单日峰值引用', value: '6 次', size: 75 },
    ],
    note: 'Google AI 摘要与 Gemini 分别按同口径连续观测统计，数据来自真实多平台追踪记录。',
    question: '已经上线的采购指南，搜索引擎能顺利发现并持续放大收录吗？',
    takeaway: <>线上巡检时，我把新上线的采购指南链接与站点的 <code>sitemap.xml</code> 逐条比对，第一时间发现新页面尚未同步补录。页面虽能直接访问，但缺少站点地图入口会拖慢引擎发现速度——及时把这类隐性技术卡点拎出来，才能让内容投入持续转化成收录与引用增量。</>,
  },
  {
    tab: '多语种交付', title: '跨 6 语种多品牌持续交付', focus: '市场基线测绘与多国技术 SEO',
    background: '长期并行承接消费电子、户外储能与北美户储、AI 创意工具及重工机械等 7+ 出海品牌交付，横跨美、德、日、韩、巴西、秘鲁 6 大市场与语种。',
    work: <>在北美户储新线中，基于 <strong>300 条真实引擎追踪样本</strong>建立 4 个核心主题的可见度基线——优势主题达 <strong>62.78%</strong>，其余 3 个主题落在 <strong>21%–27%</strong>，让后续资源投放精确对准增长缺口；同步在多国站点完成技术 SEO 诊断与结构化改版落地。</>,
    stat: '300', unit: '条真实追踪样本 · 4 大核心主题基线',
    chart: '北美户储 · 核心主题可见度分布',
    bars: [
      { label: '核心优势主题', value: '62.78%', size: 62.78 },
      { label: '其余三个增长缺口主题', value: '21%–27%', size: 27, start: 21 },
    ],
    note: '横轴为 0–100%，短线段表示三个待攻坚主题的分布区间，用于锁定后续内容与站点优先级。',
    question: '跨到德、日、韩、巴西、秘鲁，如何把增长经验稳定复制？',
    takeaway: '每个非英语市场都坚持「先查站点底座，再做本土内容」：分别在德语、日语、韩语、巴西葡语和秘鲁西语站点完成从抓取收录、页面结构化数据到正文产品事实一致性的系统诊断，并把问题按业务优先级输出为可直接落地的整改方案，保证不同语言市场都能稳步产出高引内容。',
  },
];

function Dossiers() {
  const [selected, setSelected] = useState(0);
  const [dir, setDir] = useState<1 | -1>(1);
  const tablistRef = useRef<HTMLDivElement>(null);
  const [slider, setSlider] = useState<{ x: number; w: number; ready: boolean }>({ x: 0, w: 0, ready: false });

  useLayoutEffect(() => {
    const el = tablistRef.current;
    if (!el) return;
    const measure = () => {
      const btn = el.querySelector<HTMLButtonElement>(`#gg-tab-${selected}`);
      if (!btn) return;
      setSlider({ x: btn.offsetLeft, w: btn.offsetWidth, ready: true });
    };
    measure();
    const ro = new ResizeObserver(measure);
    ro.observe(el);
    return () => ro.disconnect();
  }, [selected]);

  const choose = (next: number) => {
    if (next === selected) return;
    setDir(next > selected ? 1 : -1);
    setSelected(next);
  };

  const navigate = (event: KeyboardEvent<HTMLButtonElement>, index: number) => {
    const last = dossiers.length - 1;
    const targets: Record<string, number> = {
      ArrowRight: index === last ? 0 : index + 1,
      ArrowLeft: index === 0 ? last : index - 1,
      Home: 0, End: last,
    };
    const target = targets[event.key];
    if (target === undefined) return;
    event.preventDefault();
    choose(target);
    document.getElementById(`gg-tab-${target}`)?.focus();
  };

  return (
    <section id="dossiers" className="gg-act">
      <p className="gg-micro">03 / CASE FILES</p>
      <h2>匿名实战档案</h2>
      <div ref={tablistRef} className="gg-tabs" role="tablist" aria-label="选择实战档案">
        <span
          aria-hidden="true"
          className="gg-tab-slider"
          style={{ opacity: slider.ready ? 1 : 0, width: slider.w, transform: `translate3d(${slider.x}px, 0, 0)` }}
        />
        {dossiers.map(({ tab }, i) => (
          <button key={tab} type="button" role="tab" id={`gg-tab-${i}`} aria-selected={i === selected}
            aria-controls={`gg-file-${i}`} tabIndex={i === selected ? 0 : -1}
            onClick={() => choose(i)} onKeyDown={event => navigate(event, i)}>
            <span>档案 0{i + 1}</span>{tab}
          </button>
        ))}
      </div>
      {dossiers.map((file, i) => (
        <div key={file.title} className="gg-file" id={`gg-file-${i}`} role="tabpanel"
          aria-labelledby={`gg-tab-${i}`} tabIndex={0} hidden={selected !== i}>
          {selected === i && (
            <div key={`file-${i}`} className="gg-glide-panel" data-dir={dir > 0 ? 'next' : 'prev'}>
              {'customView' in file && file.customView ? (
                <AttributionCaseStudy />
              ) : (
                <>
                  <div className="gg-evidence">
                    <div>
                      <span className="gg-micro">{file.focus}</span>
                      <h3>{file.title}</h3>
                      <p>{file.background}</p>
                      <p>{file.work}</p>
                    </div>
                    <figure>
                      <div className="gg-stat">{file.stat}</div>
                      <p>{file.unit}</p>
                      <figcaption>{file.chart}</figcaption>
                      {file.bars?.map(bar => {
                        const start = 'start' in bar ? (bar.start ?? 0) : 0;
                        return (
                          <div className="gg-bar" key={bar.label}>
                            <div>{bar.label}<b>{bar.value}</b></div>
                            <div aria-hidden><i style={{ marginLeft: `${start}%`, width: `${bar.size - start}%` }} /></div>
                          </div>
                        );
                      })}
                      <p className="gg-note">{file.note}</p>
                    </figure>
                  </div>
                  <div className="gg-finding">
                    <h4>{file.question}</h4>
                    <p>{file.takeaway}</p>
                  </div>
                </>
              )}
            </div>
          )}
        </div>
      ))}
    </section>
  );
}

interface PipelineStage {
  code: string;
  layer: string;
  brief: string; // Strictly <= 10 chars inside flowchart node
  principle: string;
  factors: readonly string[];
  consequence: string;
  faultTag: string;
}

const pipelineStages: readonly PipelineStage[] = [
  {
    code: '01',
    layer: '传输与响应',
    brief: '消跳转，保爬虫直达',
    principle:
      '搜索引擎与 AI 抓取器访问网站时，第一毫秒先经过 DNS、TLS 握手与服务器 HTTP 状态响应。这一层决定请求能否顺畅抵达正文，还是在进门前就被多重跳转、区域重定向或风控策略直接挡在门外。',
    factors: [
      'HTTP 状态码稳定性与多余重定向链条长度',
      '主流搜索与 AI 抓取器的访问放行边界',
      '边缘缓存与按 IP 强跳转对抓取一致性的影响',
    ],
    consequence: '信号在入口直接中断，后续内容再扎实也无法进入抓取队列。',
    faultTag: '入口受阻 · 抓取中断',
  },
  {
    code: '02',
    layer: '源码与渲染',
    brief: '源码直出，拒绝空壳',
    principle:
      '人类在浏览器里看到的是前端脚本运行完的成品界面，但大量检索与 AI 抓取器会优先解析服务器返回的首包 HTML 源码。当核心参数、价格或对比结论依赖客户端异步渲染时，机器读到的只是一个空壳。',
    factors: [
      '首包静态 HTML 与渲染后页面之间的有效正文落差',
      '核心规格表、决策结论与关键事实的渲染层级',
      '弹窗、折叠组件与异步接口对机器可见性的遮蔽风险',
    ],
    consequence: '页面虽能正常打开，但核心商业事实进不了候选池，被引擎视为空白页。',
    faultTag: '源码空壳 · 事实丢失',
  },
  {
    code: '03',
    layer: '索引与拓扑',
    brief: '定主版，畅通收录链',
    principle:
      '页面能被读到，不等于引擎能及时发现它，也不等于引擎知道该把权重归给哪一个 URL。站点地图、规范指向与多语种互指关系共同构成了站点的索引地图。',
    factors: [
      '新上线内容与站点地图（Sitemap）的同步发现时效',
      '规范链接（Canonical）与多语种站点的区域指向一致性',
      '筛选参数 URL 膨胀对全站抓取预算与权重的稀释',
    ],
    consequence: '优质页面长期停留在未收录状态，或在不同语言与参数版本间互相分流权重。',
    faultTag: '索引分流 · 收录滞后',
  },
  {
    code: '04',
    layer: '语义与实体',
    brief: '锁实体，口径零打架',
    principle:
      '人眼靠字号、留白和配图理解“这是哪款型号、适用什么场景”，机器则依赖文档语义层级与结构化实体声明建立可信事实图谱。只要底层声明与可见正文出现口径冲突，模型就会降低采信意愿。',
    factors: [
      'HTML 语义层级与主体内容区的机器可读清晰度',
      '产品、品牌与文章实体声明的完整度及型号匹配度',
      '站内产品页、指南页与第三方信源间的参数口径一致性',
    ],
    consequence: '模型因实体歧义或参数打架不敢采信官网，转而引用表述更清晰的竞品或第三方站。',
    faultTag: '实体歧义 · 置信下降',
  },
  {
    code: '05',
    layer: '体验与闭环',
    brief: '控加载，防上线漂移',
    principle:
      '过慢的首屏加载会直接触发抓取与解析降级；更重要的是，真实线上站点会随改版、插件更新或媒体改标题不断漂移，技术优化不是一次性验收，而是与多引擎引用反馈绑定的持续闭环。',
    factors: [
      '核心加载性能（首屏渲染速度与视觉布局稳定性）',
      '发布后 7–14 天的线上源码、标题与索引回归状态',
      '技术改造前后在多引擎回答中的引用与提及变化对照',
    ],
    consequence: '前期改好的底座在后续运营迭代中悄然失效，引用表现高开低走却无从察觉。',
    faultTag: '上线漂移 · 效果回落',
  },
];

function TechSeo() {
  const [active, setActive] = useState(0);
  const [dir, setDir] = useState<1 | -1>(1);
  const [simulateFault, setSimulateFault] = useState(false);
  const [paused, setPaused] = useState(false);
  const [reduced, setReduced] = useState(false);

  useEffect(() => {
    const preference = window.matchMedia('(prefers-reduced-motion: reduce)');
    const sync = () => setReduced(preference.matches);
    sync();
    preference.addEventListener('change', sync);
    return () => preference.removeEventListener('change', sync);
  }, []);

  const pick = (i: number) => {
    if (i === active) return;
    setDir(i > active ? 1 : -1);
    setActive(i);
  };

  const navigateStages = (event: KeyboardEvent<HTMLButtonElement>, index: number) => {
    const last = pipelineStages.length - 1;
    const targets: Record<string, number> = {
      ArrowRight: index === last ? 0 : index + 1,
      ArrowDown: index === last ? 0 : index + 1,
      ArrowLeft: index === 0 ? last : index - 1,
      ArrowUp: index === 0 ? last : index - 1,
      Home: 0,
      End: last,
    };
    const target = targets[event.key];
    if (target === undefined) return;
    event.preventDefault();
    pick(target);
    document.getElementById(`gg-stage-btn-${target}`)?.focus();
  };

  const stage = pipelineStages[active]!;
  const stopped = paused || reduced;

  return (
    <section id="tech-seo" className="gg-act">
      <p className="gg-micro">04 / TECHNICAL ARCHITECTURE &amp; LIFT</p>
      <h2>网站代码原理与技术优化实证</h2>
      <p className="gg-intro">
        从网站代码的第一性原理看，一篇优质内容要变成 AI 回答里的稳定引用，必须完整穿越五道底层技术关口。下面仅拆解这条信号链路的工作原理与核心考量维度，让技术价值一眼可见。
      </p>

      <div className="gg-pipe-card" data-paused={stopped} data-fault={simulateFault}>
        <div className="gg-pipe-head">
          <div className="gg-micro">
            <span>FIG. 03 <b>/</b> 网站代码到 AI 引用的五层信号管线</span>
          </div>
          <div className="gg-pipe-controls">
            <button
              type="button"
              className="gg-fault-toggle"
              aria-pressed={simulateFault}
              onClick={() => setSimulateFault((prev) => !prev)}
            >
              {simulateFault ? (
                <>
                  <RotateCcw size={13} aria-hidden />
                  恢复全链路通畅
                </>
              ) : (
                <>
                  <AlertTriangle size={13} aria-hidden />
                  模拟第 {stage.code} 层卡点
                </>
              )}
            </button>
            <button
              type="button"
              className="gg-motion-toggle"
              onClick={() => setPaused((p) => !p)}
              disabled={reduced}
              aria-label={reduced ? '已按系统设置关闭动画' : paused ? '播放信号流动画' : '暂停信号流动画'}
            >
              {stopped ? <Play size={12} fill="currentColor" aria-hidden /> : <Pause size={12} fill="currentColor" aria-hidden />}
              {reduced ? '静态' : paused ? '播放' : '暂停'}
            </button>
          </div>
        </div>

        <div className="gg-pipe-stage">
          {/* Desktop / wide horizontal SVG signal track */}
          <svg
            viewBox="0 0 1000 54"
            className="gg-pipe-svg"
            aria-hidden="true"
            preserveAspectRatio="none"
          >
            {[0, 1, 2, 3, 4, 5].map((segIdx) => {
              // 6 segments aligned dead-center over the 5 equal grid columns
              const xs = [12, 96, 298, 500, 702, 904, 988];
              const x1 = xs[segIdx]!;
              const x2 = xs[segIdx + 1]!;
              const isLost = simulateFault && segIdx > active;
              const isBlockedEntry = simulateFault && segIdx === active;
              const pathD = `M ${x1} 27 L ${x2} 27`;
              return (
                <g key={segIdx} className={isLost ? 'gg-seg-lost' : isBlockedEntry ? 'gg-seg-fault' : 'gg-seg-ok'}>
                  <path d={pathD} className="gg-seg-base" />
                  {!isLost && (
                    <path
                      d={pathD}
                      pathLength="100"
                      className="gg-seg-pulse"
                      style={{ animationDelay: `${segIdx * 0.24}s` }}
                    />
                  )}
                </g>
              );
            })}
            {[96, 298, 500, 702, 904].map((cx, i) => {
              const isSelected = i === active;
              const isFaultNode = simulateFault && i === active;
              const isDownstream = simulateFault && i > active;
              return (
                <g
                  key={cx}
                  className={
                    isFaultNode
                      ? 'gg-dot-fault'
                      : isDownstream
                        ? 'gg-dot-lost'
                        : isSelected
                          ? 'gg-dot-active'
                          : 'gg-dot-ok'
                  }
                >
                  {isSelected && <circle cx={cx} cy="27" r="14" className="gg-dot-ring" />}
                  <circle cx={cx} cy="27" r={isSelected ? 7.5 : 5.5} className="gg-dot-core" />
                </g>
              );
            })}
          </svg>

          <div className="gg-pipe-endpoints gg-micro" aria-hidden="true">
            <span>INPUT · 网站源码</span>
            <span className={simulateFault ? 'gg-endpoint-lost' : 'gg-endpoint-ok'}>
              {simulateFault ? `SIGNAL LOST · ${stage.faultTag}` : 'OUTPUT · AI 稳定引用'}
            </span>
          </div>

          <div className="gg-pipe-nodes" role="tablist" aria-label="网站代码五层技术管线">
            {pipelineStages.map((item, i) => {
              const isSelected = i === active;
              const isFault = simulateFault && i === active;
              const isDownstream = simulateFault && i > active;
              return (
                <button
                  key={item.code}
                  id={`gg-stage-btn-${i}`}
                  type="button"
                  role="tab"
                  aria-selected={isSelected}
                  aria-controls="gg-pipe-explain"
                  tabIndex={isSelected ? 0 : -1}
                  data-state={isFault ? 'fault' : isDownstream ? 'lost' : isSelected ? 'active' : 'ok'}
                  onClick={() => pick(i)}
                  onKeyDown={(e) => navigateStages(e, i)}
                >
                  <span className="gg-node-code">
                    {item.code}
                    {isFault && <em>阻断</em>}
                  </span>
                  <strong className="gg-node-layer">{item.layer}</strong>
                  <span className="gg-node-brief">{item.brief}</span>
                </button>
              );
            })}
          </div>
        </div>

        <div
          id="gg-pipe-explain"
          key={`stage-${active}-${simulateFault ? 'f' : 'ok'}`}
          className="gg-pipe-explain gg-glide-panel"
          data-dir={dir > 0 ? 'next' : 'prev'}
          role="tabpanel"
          aria-labelledby={`gg-stage-btn-${active}`}
          aria-live="polite"
        >
          <div className="gg-pipe-explain-head">
            <div>
              <span className="gg-micro">
                STAGE {stage.code} · {stage.layer}
                {simulateFault ? ` · 故障模拟：${stage.faultTag}` : ' · 原理拆解与考量维度'}
              </span>
              <h3>{stage.brief}</h3>
            </div>
          </div>

          <div className="gg-pipe-cols">
            <div>
              <span className="gg-micro">底层原理 · 这是什么</span>
              <p>{stage.principle}</p>
            </div>
            <div>
              <span className="gg-micro">诊断考量 · 我们会看哪些因素</span>
              <ul className="gg-factor-list">
                {stage.factors.map((factor) => (
                  <li key={factor}>{factor}</li>
                ))}
              </ul>
            </div>
            <div className={simulateFault ? 'gg-consequence-fault' : 'gg-consequence-box'}>
              <span className="gg-micro">卡点代价 · 不处理会怎样</span>
              <p>{stage.consequence}</p>
            </div>
          </div>

          <p className="gg-note gg-ip-note">
            注：此处仅从 Web 底层原理拆解「这是什么」与「会考量哪些维度」；具体检测脚本、权重评估模型与代码改造方案依站点技术栈独立交付，不在公开页展开。
          </p>
        </div>
      </div>

      <div className="gg-lift-card">
        <div className="gg-lift-head">
          <span className="gg-micro">CAUSAL PROOF · 匿名 B2B 客户技术优化月报实证</span>
          <h3>11 个核心产品页底座重构落地，直接带动双平台引用同步上扬</h3>
        </div>
        <div className="gg-lift-timeline">
          <div className="gg-lift-step">
            <span>阶段一 · 底座整改</span>
            <strong>11 个核心产品页全面上线</strong>
            <p>逐页打通源码直出、实体声明与 6 篇深度采购指南上线验收，并锁定站点地图补录优先级。</p>
          </div>
          <div className="gg-lift-arrow" aria-hidden><ArrowRight size={18} /></div>
          <div className="gg-lift-step">
            <span>阶段二 · Google AI 破冰</span>
            <strong>单周 8 次引用 · 单日峰值 6 次</strong>
            <p>优化效果释放后，Google AI 摘要首次直接引用官网并快速起量（覆盖 4 篇采购指南），正式切入同行工厂主阵地。</p>
          </div>
          <div className="gg-lift-arrow" aria-hidden><ArrowRight size={18} /></div>
          <div className="gg-lift-step">
            <span>阶段三 · Gemini 稳居首位</span>
            <strong>47.2% 提及率 · 连续多周第 1</strong>
            <p>连续 7 天保持 177 次品牌提及与 26 次官网直链，单条回答多次同时引用官网 2 篇内容，稳居品类中国供应商官网首位。</p>
          </div>
        </div>
      </div>
    </section>
  );
}

const decisions = [
  {
    title: '先加稿，还是先查站点？',
    a: '增加发稿量',
    risk: '页面渲染异常、站点地图漏录，或者不同页面把同一参数写成两个值。此时继续铺稿，只会把原来的问题带到更多渠道。',
    b: '先查可抓取性与事实底座',
    reason: '我先确认引擎能读到页面，再核对产品规格与适用条件。等官网能给出一致的依据，再围绕缺少答案的场景补内容。',
  },
  {
    title: '怎样判断增长能否重现？',
    a: '拿一次漂亮的回答或裸次数报喜',
    risk: '绝对被引次数极易受爬取体量与上线天数干扰，品牌也可能刚巧被提到、依据却来自别的网站，换个时间再问名单就会洗牌。',
    b: '固定题池，按同窗口归一化复测',
    reason: '在相同题池与上线时间窗下，我合并加密跳转链路，分开记录进池率、正向推荐转化率与同期外部第一竞品倍数，才能真正看清增长落在哪一步。',
  },
  {
    title: '一份英文稿能覆盖多少市场？',
    a: '统一翻译，跨渠道分发',
    risk: '照搬官网卖点，媒体稿就少了比较依据。把同一篇宣传文贴进当地社区，既答非所问，也有被限流或删帖的风险。',
    b: '按当地问法和渠道重写',
    reason: '官网给出可核实的参数和使用场景，第三方媒体说明比较条件与差异。在社区里，我先读当地用户的讨论，再判断什么信息值得补充。',
  },
];

function Tradeoffs() {
  return (
    <section id="tradeoffs" className="gg-act">
      <p className="gg-micro">05 / TRADE-OFFS</p>
      <h2>关键取舍与判断</h2>
      {decisions.map(({ title, a, risk, b, reason }, i) => (
        <div className="gg-decision" key={title}>
          <h3><span>0{i + 1}</span>{title}</h3>
          <div className="gg-options">
            <div><span className="gg-micro">OPTION A</span><h4>{a}</h4><p>{risk}</p></div>
            <div><span className="gg-micro"><Check size={14} aria-hidden /> OPTION B · 我的选择</span><h4>{b}</h4><p>{reason}</p></div>
          </div>
        </div>
      ))}
    </section>
  );
}

function Reflection() {
  return (
    <section id="reflection" className="gg-act">
      <p className="gg-micro">06 / AFTERWORD</p>
      <h2>角色边界与复盘</h2>
      <div className="gg-roles">
        <div>
          <h3>我亲自操盘的核心交付</h3>
          <p>主导品牌事实底座梳理、多语种官网技术 SEO 诊断、高引内容策划与上线巡检，以及多平台 AI 引用监测、可视化对客复盘和团队提效工具搭建。</p>
        </div>
        <div>
          <h3>跨角色协同与成果口径</h3>
          <p>与项目经理及产研团队紧密联动，把一线共性需求推动为正式产品功能；单批次文章获引率严格按个人交付统计，官网在各引擎的整体跃升则是跨角色协同推进的成果。</p>
        </div>
      </div>
      <blockquote>“发布不等于交付结束。”</blockquote>
      <div className="gg-closing">
        <div>
          <h3>一条链接教我的事</h3>
          <p>早期看到稿件过审、链接发回，我就觉得工作结束了。后来回到线上才发现，媒体会改 URL 和标题，官网更新了文章，站点地图却可能还停在上一版。后台那一行「已发布」，掩盖了页面错失自然曝光的风险。</p>
          <p>现在，我固定在发布后 <strong>7–14 天</strong>做线上巡检。下一阶段，我想把巡检发现的问题和后续引用变化放在一起看，分清哪些修正恢复了访问，哪些内容确实开始被用作回答依据。</p>
        </div>
        <aside>
          <h3>从电气工程到 GEO</h3>
          <p>本科读电气工程，排故时要先定位故障节点，设好对照，再测一次。我把这个习惯带到增长工作里。每做一次改动，我都要能说清楚，下一次观测什么，才知道它有没有用。</p>
          <p className="gg-signature">葛仁佑 <span>/ 柚子</span></p>
        </aside>
      </div>
      <div className="gg-end gg-micro"><span>GLOBAL GROWTH　/　01</span><a href="#overview">返回头版 <ArrowUp size={15} aria-hidden /></a></div>
    </section>
  );
}

export default function GlobalGeoGrowthExperience({ project, prev, next }: ExperienceProps) {
  const [selected, setSelected] = useState(0);
  const video = project.video;
  return (
    <article data-project-slug={project.slug} data-bg={getThemePreset(project.theme).bg} data-accent={project.accentColor} className="relative z-10 min-h-screen overflow-x-clip pt-24 sm:pt-28 gg-site">
      <div className="gg-sheet">
        <section id="overview">
          <Masthead />
          <div className="gg-hero">
            <div className="gg-lead">
              <p className="gg-micro">一线手记　/　葛仁佑 · 柚子</p>
              <h1>让出海品牌在多语种 <br />AI 回答里，从「查无此人」<br />走到<em>「稳定获引」</em></h1>
              <p>作为电气工程本科生，我用排查故障的思路做海外 GEO。从用户的一句提问追到回答引用的那一页，再复测改动是否有效。</p>
            </div>
            <Atlas selected={selected} onSelect={setSelected} />
          </div>
          <Benchmarks />
          {video?.mp4Url && (
            <details className="gg-clip" onToggle={event => {
              if (!event.currentTarget.open) event.currentTarget.querySelector('video')?.pause();
            }}>
              <summary>{video.name} <Plus size={20} aria-hidden /></summary>
              <video controls playsInline preload="none" poster={withBasePath(video.thumbnailUrl)}
                aria-label={video.name} src={withBasePath(video.mp4Url)} />
              <p>{video.description}</p>
            </details>
          )}
        </section>
        <div className="gg-layout">
          <ChapterRail />
          <div className="gg-body">
            <MarketNotes selected={selected} onSelect={setSelected} />
            <Context />
            <Dossiers />
            <TechSeo />
            <Tradeoffs />
            <Reflection />
          </div>
        </div>
      </div>
      <ExperienceFooterNav project={project} prev={prev} next={next} />
    </article>
  );
}
