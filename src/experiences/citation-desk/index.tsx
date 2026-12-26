'use client';

import { useEffect, useId, useLayoutEffect, useRef, useState, type KeyboardEvent, type MouseEvent } from 'react';
import { createPortal } from 'react-dom';
import {
  ArrowRight, ArrowUpRight, BookOpenCheck, Boxes, Check, CircleCheck, CircleMinus,
  Clock3, Code2, Database, Download, FileCheck2, FileImage, FileSpreadsheet, FileText,
  FolderInput, GitBranch, Globe2, HardDrive, Layers3, MapPinOff, Maximize2, Minimize2, Monitor, Pause,
  Play, ScanLine, ShieldCheck, SquareTerminal, Workflow, X, ZoomIn,
} from 'lucide-react';
import { ExperienceFooterNav, type ExperienceProps } from '../ExperienceFooterNav';
import { getThemePreset } from '@/content/themes';
import { withBasePath } from '@/lib/basePath';
import './styles.css';

const EVIDENCE_IMG = '/art/citation-desk-evidence.webp';

const chapters = [
  ['workbench', '交互演播台'],
  ['origin', '业务痛点与双轨破局'],
  ['architecture', '工作流与四态质检'],
  ['tradeoffs', '设计取舍与证据边界'],
] as const;

const metrics = [
  ['7', '人', '一线团队日常使用', '非技术同事开箱即用，替代逐篇手工核验'],
  ['15–30', '分钟', '单批自动核验留证', '替代过去半天至 1 天的人工逐篇检索与截屏留档'],
  ['2', '项', '推动公司产研正式上线', 'AI 引用效果追踪与技术报告自动生成'],
  ['3', '平台', '多引擎同口径留证', '覆盖 ChatGPT · Gemini · Google AI 真实网页观测'],
];

const states = [
  { name: 'Cited', label: '命中', icon: CircleCheck, rule: '来源与目标 URL 精确匹配', action: '标绿并核验长图' },
  { name: 'Not Cited', label: '未命中', icon: CircleMinus, rule: '观测完整，来源中没有目标链接', action: '仅记状态，不截图' },
  { name: 'Region Conflict', label: '地区冲突暂停', icon: MapPinOff, rule: '出口国家与页面识别地区冲突', action: '保留双字段，暂停复核' },
  { name: 'Timeout', label: '异常待重试', icon: Clock3, rule: '超时或外部异常，回答不完整', action: '等待重试，排除出统计' },
] as const;

const samples = [
  { title: '城市夜景摄影指南', slug: 'night', country: '美国', lang: 'EN', platform: 'ChatGPT', state: 0 },
  { title: '轻量化徒步装备清单', slug: 'hiking', country: '日本', lang: 'JA', platform: 'Gemini', state: 1 },
  { title: '家庭咖啡冲煮手册', slug: 'coffee', country: '德国', lang: 'DE', platform: 'Google AI', state: 2 },
  { title: '小空间照明设计', slug: 'lighting', country: '英国', lang: 'EN', platform: 'ChatGPT', state: 3 },
] as const;

const stages = [
  { name: '批量导入任务', short: '导入', icon: FolderInput, note: '从 CSV 或项目清单读取文章，按目标国家匹配提问语言。' },
  { name: '跨平台网页核验', short: '核验', icon: ScanLine, note: '按平台串行观测，每条任务使用独立的浏览器会话。' },
  { name: '命中高亮与证据截图', short: '留证', icon: FileImage, note: '精确命中才保存完整长图，未命中仅记录状态。' },
  { name: '离线复盘报告', short: '报告', icon: BookOpenCheck, note: '汇总本批次的判定与原始链接，下载后可直接离线传阅。' },
] as const;

function DeskMark() {
  const id = useId();
  return (
    <svg className="cd-mark" viewBox="0 0 96 96" aria-hidden="true">
      <defs>
        <linearGradient id={id + 'rim'} x2=".76" y2="1">
          <stop stopColor="#fff"/><stop offset=".26" stopColor="#64676e"/>
          <stop offset=".48" stopColor="#f6f5f3"/><stop offset=".72" stopColor="#41434a"/>
          <stop offset="1" stopColor="#c5c5ca"/>
        </linearGradient>
        <linearGradient id={id + 'face'} x2=".32" y2="1">
          <stop stopColor="#575b63"/><stop offset=".55" stopColor="#22242a"/><stop offset="1" stopColor="#0d0f13"/>
        </linearGradient>
        <linearGradient id={id + 'ink'} x2=".25" y2="1">
          <stop stopColor="#ffbd73"/><stop offset=".45" stopColor="#ff852f"/><stop offset="1" stopColor="#ff5900"/>
        </linearGradient>
        <pattern id={id + 'grain'} width="3" height="2" patternUnits="userSpaceOnUse">
          <path d="M0 0H3" stroke="white" strokeOpacity=".09"/>
        </pattern>
      </defs>
      <rect x="2" y="2" width="92" height="92" rx="23" fill={`url(#${id}rim)`}/>
      <rect x="4" y="4" width="88" height="88" rx="21" fill="#101114"/>
      <rect x="6" y="6" width="84" height="84" rx="20" fill={`url(#${id}face)`} stroke="#ffffff35"/>
      <rect x="6" y="6" width="84" height="84" rx="20" fill={`url(#${id}grain)`}/>
      <path className="cd-quote" fill={`url(#${id}ink)`} stroke="#ffba674d"
        d="M23 30Q23 27 26 27H43V46L32 62H22L29 46H23ZM52 30Q52 27 55 27H72V46L61 62H51L58 46H52Z"/>
      <path d="M21 72H74" stroke="#ff8937" strokeWidth="3.5" strokeLinecap="round"/>
    </svg>
  );
}

type MotionProps = { playing: boolean; toggle: () => void };

function MotionButton({ playing, toggle }: MotionProps) {
  const Icon = playing ? Pause : Play;
  const label = playing ? '暂停' : '播放';
  return (
    <button type="button" className="cd-motion" onClick={toggle} aria-label={label + '页面动效'}>
      <Icon size={12} fill="currentColor" aria-hidden="true"/><span>{label}</span>
    </button>
  );
}

function ChapterNav({ motion }: { motion: MotionProps }) {
  const [active, setActive] = useState('workbench');
  const navRef = useRef<HTMLElement>(null);
  const [pill, setPill] = useState<{ x: number; w: number; ready: boolean }>({ x: 0, w: 0, ready: false });

  useEffect(() => {
    const sections = chapters.map(([id]) => document.getElementById(id)!);
    let observer: IntersectionObserver;
    const watch = () => {
      observer?.disconnect();
      const line = Math.max(150, Math.round(window.innerHeight * 0.3));
      observer = new IntersectionObserver(entries => {
        for (const entry of entries) {
          if (entry.isIntersecting) setActive(entry.target.id);
        }
      }, { rootMargin: `-${line}px 0px ${line + 1 - window.innerHeight}px 0px` });
      sections.forEach(section => observer.observe(section));
    };
    watch();
    window.addEventListener('resize', watch);
    return () => {
      observer.disconnect();
      window.removeEventListener('resize', watch);
    };
  }, []);

  useLayoutEffect(() => {
    const nav = navRef.current;
    if (!nav) return;
    const measure = () => {
      const link = nav.querySelector<HTMLAnchorElement>(`a[href="#${active}"]`);
      if (!link) return;
      setPill({ x: link.offsetLeft, w: link.offsetWidth, ready: true });
    };
    measure();
    const ro = new ResizeObserver(measure);
    ro.observe(nav);
    return () => ro.disconnect();
  }, [active]);

  return (
    <nav ref={navRef} className="cd-chapters" aria-label="项目章节">
      <span
        aria-hidden="true"
        className="cd-chapter-indicator"
        style={{
          opacity: pill.ready ? 1 : 0,
          width: pill.w,
          transform: `translate3d(${pill.x}px, 0, 0)`,
        }}
      />
      {chapters.map(([id, title], i) => (
        <a key={id} href={'#' + id} aria-label={`0${i + 1} ${title}`} aria-current={active === id ? 'location' : undefined}>
          <span>0{i + 1}</span><b>{title}</b>
        </a>
      ))}
      <MotionButton {...motion}/>
    </nav>
  );
}

function Status({ state }: { state: number }) {
  const { name, label, icon: Icon } = states[state]!;
  return (
    <span className="cd-status" data-state={state}>
      <Icon size={15} aria-hidden="true"/><span>{name}</span>{label}
    </span>
  );
}

function Pipeline() {
  const tracks = [
    'M21 16H85C119 16 120 56 156 56H240',
    'M21 60H240',
    'M21 104H85C119 104 120 64 156 64H240',
  ];
  return (
    <svg className="cd-pipeline" viewBox="0 0 480 120" fill="none" aria-hidden="true">
      {tracks.map((d, i) => (
        <g key={d}>
          <path d={d} stroke="#ff8e423f" strokeWidth="1.5"/>
          <path d={d} className="cd-signal" pathLength="100" stroke="#ff8d41" style={{ animationDelay: `-${i * .73}s` }}/>
          <g transform={`translate(21 ${16 + 44 * i})`}>
            <rect x="-15" y="-15" width="30" height="30" rx="9" fill="#262931" stroke="#ffffff38"/>
            <FileText x="-8" y="-8" size={16} color="#d0d3dc"/>
          </g>
        </g>
      ))}
      {states.map(({ name, icon: Icon }, i) => {
        const y = 12 + i * 32;
        const d = `M240 60H314C355 60 351 ${y} 393 ${y}H459`;
        return (
          <g key={name} data-state={i}>
            <path d={d} stroke="currentColor" strokeOpacity=".35" strokeWidth="1.5"/>
            <path d={d} className="cd-signal cd-output" pathLength="100" stroke="currentColor" style={{ animationDelay: `${i * 2 - 1}s` }}/>
            <circle cx="459" cy={y} r="11" fill="#171a20" stroke="currentColor" strokeOpacity=".45"/>
            <Icon x="452" y={y - 7} size={14}/>
          </g>
        );
      })}
      <g transform="translate(240 60)">
        {Array.from({ length: 4 }, (_, i) => (
          <path key={i} transform={`rotate(${i * 90})`} d="M-20 -42V-32M-10 -42V-32M0 -42V-32M10 -42V-32M20 -42V-32" stroke="#ff984a" strokeWidth="3"/>
        ))}
        <rect className="cd-chip" x="-34" y="-34" width="68" height="68" rx="14" fill="#3c271b" stroke="#ffac61"/>
        <rect x="-28" y="-28" width="56" height="56" rx="10" fill="#ff751a" fillOpacity=".16" stroke="#ff8d4159"/>
        <ScanLine x="-18" y="-18" size={36} strokeWidth={1.6} color="#ff994e"/>
      </g>
    </svg>
  );
}

function BatchList({ importing }: { importing: boolean }) {
  return (
    <>
      {importing ? (
        <div className="cd-file">
          <FileSpreadsheet size={30}/><div>articles.csv<small>4 篇文章 · 标题、目标 URL、国家与语种</small></div>
          <Check size={18}/>
        </div>
      ) : <div className="cd-flow"><Pipeline/></div>}
      <table className="cd-list">
        <thead><tr><th>文章 / 目标 URL</th><th>{importing ? '国家' : '观测平台'}</th><th>{importing ? '提问语言' : '判定结果'}</th></tr></thead>
        <tbody>
          {samples.map(({ title, slug, platform, country, lang, state }) => (
            <tr key={slug} style={importing ? undefined : { animationDelay: `${state * 2}s` }}>
              <td><div><FileText size={16}/><span>{title}<small>example.org/{slug}</small></span></div></td>
              <td>{importing ? country : platform}</td>
              <td>{importing ? lang : <Status state={state}/>}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </>
  );
}

type OpenLightboxFn = (originEl?: HTMLElement | null) => void;

function EvidencePreview({ onZoom }: { onZoom: OpenLightboxFn }) {
  const shotRef = useRef<HTMLButtonElement>(null);
  return (
    <div className="cd-evidence">
      <button
        ref={shotRef}
        type="button"
        className="cd-shot-trigger"
        onClick={(e: MouseEvent<HTMLButtonElement>) => onZoom(e.currentTarget)}
        aria-label="放大查看 ChatGPT 真实命中高亮留证截图"
      >
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img
          src={withBasePath(EVIDENCE_IMG)}
          alt="Citation Desk 自动生成的 ChatGPT 真实引用命中标绿留证截图"
          width={1600}
          height={1272}
          decoding="async"
        />
        <span className="cd-shot-badge">
          <ZoomIn size={14} aria-hidden="true" />
          点击查看大图
        </span>
      </button>
      <div className="cd-checklist">
        <Status state={0} />
        <h3>真实平台命中自动留证</h3>
        <p><Check />目标链接精确匹配，自动标绿出处与 URL</p>
        <p><Check />按原生界面结构保留来源列表与对话窗口</p>
        <p><Check />自动复检成图可读性，杜绝弹窗遮挡</p>
        <button type="button" className="cd-zoom-link" onClick={() => onZoom(shotRef.current)}>
          <ZoomIn size={14} aria-hidden="true" />
          放大核验完整原图
        </button>
      </div>
    </div>
  );
}

// The downloadable demo contains only the fixed, sanitized rows above.
function OfflineReport() {
  const rows = samples.map(({ title, slug, platform, state }) =>
    `<li><b>${title}</b> · ${platform} · ${states[state].label}<br>https://example.org/${slug}</li>`
  ).join('');
  const html = `<!doctype html><html lang="zh-CN"><meta charset="utf-8"><meta name="viewport" content="width=device-width"><title>Citation Desk · 脱敏模拟报告</title>
    <style>body{margin:8% auto;padding:1rem;max-width:44rem;font:16px/1.8 sans-serif;color:#202127}li{padding:1em 0;border-top:1px solid #ccc;overflow-wrap:anywhere}</style>
    <h1>Citation Desk · 脱敏模拟数据</h1><p>有效观测 2 条，命中 1 条，未命中 1 条。地区冲突和超时各 1 条，不计入有效观测。</p><ol>${rows}</ol></html>`;
  return (
    <div className="cd-report">
      <div className="cd-distribution">
        {states.map(({ label, name }, i) => <div key={name} data-state={i}><b>01</b>{label}</div>)}
      </div>
      <p>有效观测 2 条 · 地区冲突和超时单列，均不计入分母。</p>
      <ul>
        {samples.map(({ slug, state }) => (
          <li key={slug}><span>example.org/{slug}</span><Status state={state}/></li>
        ))}
      </ul>
      <a download="citation-desk-demo.html" href={'data:text/html;charset=utf-8,' + encodeURIComponent(html)}>
        <Download size={15}/>下载离线 HTML 报告
      </a>
    </div>
  );
}

function Desktop({ motion, video, onZoom }: { motion: MotionProps; video: ExperienceProps['project']['video']; onZoom: OpenLightboxFn }) {
  const [step, setStep] = useState(1);
  const [dir, setDir] = useState<1 | -1>(1);
  const [recording, setRecording] = useState(false);
  const [vertical, setVertical] = useState(true);
  const tablistRef = useRef<HTMLDivElement>(null);
  const [pill, setPill] = useState<{ x: number; y: number; w: number; h: number; ready: boolean }>({
    x: 0, y: 0, w: 0, h: 0, ready: false,
  });
  const player = useRef<HTMLVideoElement>(null);
  const stage = stages[step]!;
  const canWatch = video?.mp4Url || video?.webmUrl;

  const selectStep = (nextStep: number) => {
    if (nextStep === step) return;
    setDir(nextStep > step ? 1 : -1);
    setStep(nextStep);
  };

  useEffect(() => {
    const desktop = window.matchMedia('(min-width: 921px)');
    const sync = () => setVertical(desktop.matches);
    sync();
    desktop.addEventListener('change', sync);
    return () => desktop.removeEventListener('change', sync);
  }, []);

  useLayoutEffect(() => {
    const list = tablistRef.current;
    if (!list) return;
    const measure = () => {
      const btn = list.querySelector<HTMLButtonElement>(`#cd-tab-${step}`);
      if (!btn) return;
      setPill({ x: btn.offsetLeft, y: btn.offsetTop, w: btn.offsetWidth, h: btn.offsetHeight, ready: true });
    };
    measure();
    const ro = new ResizeObserver(measure);
    ro.observe(list);
    return () => ro.disconnect();
  }, [step, vertical, recording]);

  useEffect(() => {
    if (!motion.playing) player.current?.pause();
  }, [motion.playing]);

  function switchTab(event: KeyboardEvent<HTMLButtonElement>) {
    const keys: Record<string, number> = {
      ArrowDown: step + 1, ArrowRight: step + 1, ArrowUp: step - 1, ArrowLeft: step - 1,
      Home: 0, End: stages.length - 1,
    };
    const target = keys[event.key];
    if (target === undefined) return;
    event.preventDefault();
    const index = (target + stages.length) % stages.length;
    selectStep(index);
    document.getElementById(`cd-tab-${index}`)?.focus();
  }

  return (
    <div className="cd-window cd-glass">
      <div className="cd-chrome">
        <div className="cd-lights" aria-hidden="true"><i/><i/><i/></div>
        <div className="cd-appname"><DeskMark/>Citation Desk</div>
        {canWatch && <button className="cd-mode" onClick={() => setRecording(!recording)}>{recording ? '交互演示' : '观看录屏'}</button>}
        {!recording && <MotionButton {...motion}/>}
      </div>
      {recording && video ? (
        <video ref={player} width={1280} height={720} preload="metadata" playsInline muted loop controls
          poster={withBasePath(video.thumbnailUrl)} aria-label={video.name}>
          {video.webmUrl && <source src={withBasePath(video.webmUrl)} type="video/webm"/>}
          {video.mp4Url && <source src={withBasePath(video.mp4Url)} type="video/mp4"/>}
        </video>
      ) : (
        <div className="cd-workspace">
          <aside className="cd-sidebar">
            <h2>演示流程</h2>
            <div ref={tablistRef} className="cd-tablist" role="tablist" aria-label="核验流程" aria-orientation={vertical ? 'vertical' : 'horizontal'}>
              <span
                aria-hidden="true"
                className="cd-tab-indicator"
                style={{
                  opacity: pill.ready ? 1 : 0,
                  width: pill.w,
                  height: pill.h,
                  transform: `translate3d(${pill.x}px, ${pill.y}px, 0)`,
                }}
              />
              {stages.map(({ name, short, icon: Icon }, i) => (
                <button key={name} role="tab" id={`cd-tab-${i}`} aria-label={`0${i + 1} ${name}`}
                  aria-selected={step === i} aria-controls={`cd-stage-${i}`} tabIndex={step === i ? 0 : -1}
                  onKeyDown={switchTab} onClick={() => selectStep(i)}>
                  <Icon size={17}/><span>0{i + 1}</span><b>{name}</b><em>{short}</em>
                </button>
              ))}
            </div>
            <div className="cd-local"><HardDrive size={16}/>本地工作区<span>离线可用</span></div>
          </aside>
          <div className="cd-main">
            {stages.map(({ name }, i) => (
              <div key={name} role="tabpanel" id={`cd-stage-${i}`} aria-labelledby={`cd-tab-${i}`} tabIndex={0} hidden={step !== i}>
                {step === i && (
                  <div key={`stage-${i}`} className="cd-stage-glide" data-dir={dir > 0 ? 'next' : 'prev'}>
                    <div className="cd-caption"><h2>{stage.name}</h2><span>{step === 2 ? '真实平台样图' : '脱敏模拟数据'}</span></div>
                    <p>{stage.note}</p>
                    {step < 2 ? <BatchList importing={step === 0}/> : step === 2 ? <EvidencePreview onZoom={onZoom}/> : <OfflineReport/>}
                  </div>
                )}
              </div>
            ))}
            <div className="cd-bottom">
              <span>0{step + 1} / 04</span>
              <button onClick={() => selectStep((step + 1) % stages.length)}>
                {['开始核验', '查看命中证据', '汇总离线报告', '返回导入'][step]}<ArrowRight size={14}/>
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

function Heading({ index, title, intro }: { index: number; title: string; intro: string }) {
  return (
    <header className="cd-heading">
      <div>0{index} <span/> {chapters[index - 1]![1]}</div>
      <h2>{title}</h2>
      <p>{intro}</p>
    </header>
  );
}

function Origin() {
  return (
    <section className="cd-act" id="origin">
      <Heading index={2} title="同一篇文章，为什么查出了不同的结果？"
        intro="在海外 GEO 交付一线，7 人团队跨多个出海项目累计已发布 160+ 篇文章（单个重点项目即超 120 篇），每个复盘周期都要把大批已发文章逐篇放到 ChatGPT、Gemini 和 Google AI 搜索里核对并截屏留档。最难的部分发生在复盘时。"/>
      <blockquote>
        <DeskMark/>
        <p>一张截图停在回答末尾，底部的来源面板没截进去。<br/>这篇文章到底没被引用，还是我们没把证据留下来？</p>
      </blockquote>
      <p className="cd-context">登录态、历史记忆和地区定位还会改变每个人看到的回答。即便大家都查完了，把截图拼在一起，也很难还原当时的观测条件。我把问题拆成两条线，同时推进。</p>
      <div className="cd-tracks">
        <div className="cd-glass">
          <div className="cd-track-label"><GitBranch/>轨道 A · 公司产研</div>
          <h3>把共性需求推到正式上线</h3>
          <p>我把反复出现的交付问题整理成需求，提交给公司产研并持续协同跟进。两项功能均已上线，日常使用中遇到的报错和重复操作也继续反馈给团队。</p>
          <ul>
            <li><CircleCheck/>文章 AI 引用效果追踪</li>
            <li><CircleCheck/>技术优化报告自动生成</li>
          </ul>
        </div>
        <div className="cd-glass">
          <div className="cd-track-label"><Monitor/>轨道 B · 独立工具化落地</div>
          <h3>让同事今天就能批量核验</h3>
          <p>批量网页核验和原生高亮留证每天都要用，产研排期暂时覆盖不到。我把自研采集流程封装成开箱即用的跨平台桌面工作台 Citation Desk，交付给团队日常运行。</p>
          <ul>
            <li><Layers3/>一键批量检测、项目与清单管理、历史看板</li>
            <li><Check/>三页可视化工作台，非技术同事也能独立上手</li>
          </ul>
        </div>
      </div>
    </section>
  );
}

const layers = [
  {
    name: '任务编排层', en: 'Task & Locale Manager', icon: Workflow,
    title: '支持断点续跑，不怕中途断网',
    body: '每个客户项目各自保存清单与配置。导入文章标题、目标 URL 和目标市场后，自动匹配对应国家语种，逐条保存进度；中断后只续跑剩余文章，不浪费前面已经跑完的结果。',
    input: '文章清单、目标市场与语种', output: '按市场对齐的待核验队列',
    example: ['target     example.org/night', 'locale     US / EN', 'resume     单条断点续跑'],
  },
  {
    name: '独立观测层', en: 'Isolated Browser Runner', icon: Globe2,
    title: '把回答和当时的环境一起保存',
    body: '按平台逐条串行执行，每次观测使用独立的干净会话，隔离上一轮对话记忆带来的偏差。设备、出口国家、页面识别地区和时间戳随回答一并归档，方便复核差异。',
    input: '单条任务、目标平台', output: '真实网页回答、来源列表与环境记录',
    example: ['device     desktop', 'exit       US       page   US', 'observed   2026-10-12T09:30:00Z'],
  },
  {
    name: '四态判定与成图质检层', en: 'Four-State Verifier', icon: ScanLine,
    title: '先判断观测是否有效，再判命中',
    body: '地区漂移或回答超时都不能误算成零引用。只有完整有效观测才进入链接精确比对；确认命中后自动标绿目标出处，并复检最终成图的清晰度与完整性，确保直接可用于对客复盘。',
    input: '观测环境、来源链接、目标 URL', output: '四态判定结果、通过质检的命中留证图',
    example: ['result     Cited', 'target     example.org/night', 'image      evidence.png'],
  },
  {
    name: '归档交付层', en: 'Offline Evidence Pack', icon: Database,
    title: '报告里的每条结论都能回到原文',
    body: '按批次汇总结构化证据账本、命中标绿长图和原始链接。生成的零依赖离线 HTML 复盘报告，项目经理与客户在任意电脑双击即可逐条核验。',
    input: '判定记录、命中留证图', output: '证据账本、高清标绿图、离线 HTML 报告',
    example: ['ledger     evidence.json', 'capture    evidence.png', 'report     report.html'],
  },
] as const;

function LayerMap({ selected, inspect }: { selected: number; inspect: (index: number) => void }) {
  const id = useId();
  return (
    <div className="cd-map" role="group" aria-label="选择架构层查看数据流">
      <svg viewBox="0 0 400 360" fill="none" aria-hidden="true" preserveAspectRatio="none">
        <defs>
          <linearGradient id={id + 'top'} x2=".7" y2="1">
            <stop stopColor="#545d6d"/><stop offset="1" stopColor="#20252d"/>
          </linearGradient>
          <linearGradient id={id + 'active'} x2=".7" y2="1">
            <stop stopColor="#ffb466"/><stop offset=".58" stopColor="#ec6518"/><stop offset="1" stopColor="#a03e09"/>
          </linearGradient>
        </defs>
        {[56, 91, 126].map((x, i) => (
          <g key={x}>
            <path d={`M${x} 45V315`} stroke="#818995" strokeDasharray="2 5"/>
            <path d={`M${x} 45V315`} pathLength="100" className="cd-signal" stroke="#ff984c" style={{ animationDelay: `-${i * .48}s` }}/>
          </g>
        ))}
        {layers.map(({ name, icon: Icon }, i) => {
          const active = i === selected;
          const edge = active ? '#ffbe83' : '#818997';
          return (
            <g key={name} transform={`translate(91 ${42 + i * 90})`}>
              <path d="M0 0H84L95 -10H112" stroke={edge}/>
              <circle r="3" cx="112" cy="-10" fill={edge}/>
              <path d="M-70 0V10L0 43L70 10V0Z" fill={active ? '#783009' : '#171a21'} stroke={edge}/>
              <path d="M-70 0L0 -33L70 0L0 33Z" className={active ? 'cd-chip' : ''}
                fill={`url(#${id}${active ? 'active' : 'top'})`} stroke={edge}/>
              <path d="M-54 0L0 -25L54 0L0 25Z" stroke="white" strokeOpacity=".23"/>
              <g transform="matrix(1 .45 -1 .45 0 0)">
                <Icon size={26} x="-13" y="-13" color={active ? '#fff' : '#c6ceda'}/>
              </g>
              <path d="M38 21L53 14" stroke={active ? '#ffd4a3' : '#8994a5'} strokeWidth="2"/>
            </g>
          );
        })}
      </svg>
      {layers.map(({ name, en }, i) => (
        <button key={name} onClick={() => inspect(i)} aria-controls="cd-inspector" aria-pressed={selected === i}>
          <span>0{i + 1}</span><b>{name}</b><small>{en}</small>
        </button>
      ))}
    </div>
  );
}

function Architecture({ motion }: { motion: MotionProps }) {
  const [selected, inspect] = useState(2);
  const layer = layers[selected]!;
  return (
    <section className="cd-act" id="architecture">
      <Heading index={3} title="一条引用，怎样成为可复核的证据？"
        intro="采集引擎把一次核验拆成四层。点选图中的任意一层，查看它接收什么、做出什么判断，又把什么交给下一层。"/>
      <div className="cd-system cd-glass">
        <div className="cd-system-bar">
          <span><Boxes size={17}/> 多平台自动核验工作流</span>
          <MotionButton {...motion}/>
        </div>
        <div className="cd-diagram">
          <LayerMap selected={selected} inspect={inspect}/>
          <div className="cd-inspector" id="cd-inspector" aria-live="polite">
            <small>0{selected + 1} / {layer.en}</small>
            <h3>{layer.title}</h3>
            <p>{layer.body}</p>
            <dl>
              <div><dt>输入</dt><dd>{layer.input}</dd></div>
              <div><dt>输出</dt><dd>{layer.output}</dd></div>
            </dl>
            <div className="cd-code"><small><Code2 size={13}/> 脱敏示例</small>
              <code>{layer.example.join('\n')}</code>
            </div>
          </div>
        </div>
      </div>
      <div className="cd-rules">
        <h3>只有两种结果进入有效观测</h3>
        <p>在演示的 4 条任务里，1 条命中、1 条未命中。分母是 2，另两条仍需处理。</p>
        {states.map(({ name, rule, action }, i) => (
          <div key={name}><Status state={i}/><span>{rule}</span><span>{action}</span></div>
        ))}
      </div>
    </section>
  );
}

const decisions = [
  {
    a: '直接调用官方 API', b: '观测真实消费端网页', icon: Globe2,
    title: '客户验收哪一个界面，就观察哪一个界面。',
    body: 'API 返回的内容和用户在网页上真实看到的联网回答、来源列表往往不同。客户和业务复盘要核验的是真实搜索界面里哪条回答引用了哪篇文章，因此只采用真实网页观测证据。',
  },
  {
    a: '每条任务都全量截图', b: '命中留高清图，未命中记状态', icon: FileCheck2,
    title: '让每一张留证图都有明确的复盘价值。',
    body: '全量截图会把大量无关页面交给运营逐张翻找。先精确核对目标 URL，确认命中才自动标绿并保存完整来源与回答；有效未命中同样计入账本，复盘时既清爽又不丢分母。',
  },
  {
    a: '只看程序返回成功', b: '复检最终成图肉眼可读性', icon: ScanLine,
    title: '程序判「截图成功」，图里的字却可能被弹窗挡住。',
    body: '一线交付里常出现网页浮层或底部遮罩刚好盖住高亮链接的情况，单靠程序判断很容易把废图交到客户手里。为此加上了成图可读性复检，确保标绿文字、连续问答和来源面板完整清晰。',
  },
  {
    a: '只留给自己用的脚本', b: '封装为团队可用的桌面工作台', icon: SquareTerminal,
    title: '把个人效率工具，变成 7 人团队的公共杠杆。',
    body: '只留在自己电脑上的脚本很难放大团队价值，同事换台机器就会被环境配置卡住。把流程封装成开箱即用的桌面端后，非技术同事直接导入清单、一键启动，复盘时点开离线 HTML 即可交差。',
  },
];

function Tradeoffs({ onZoom }: { onZoom: OpenLightboxFn }) {
  const thumbRef = useRef<HTMLButtonElement>(null);
  return (
    <section className="cd-act" id="tradeoffs">
      <Heading index={4} title="四次业务取舍，决定工具能否真正在一线省人提效。"
        intro="从观测口径到同事拿到复盘报告，每个设计选择都只回答一件事：怎样让结果经得起客户核验，同时把团队从重复手工活里解放出来？"/>
      <ol className="cd-decisions">
        {decisions.map(({ a, b, title, body, icon: Icon }, i) => (
          <li key={a}>
            <div className="cd-options">
              <div><Icon size={17}/>取舍 0{i + 1}</div>
              <span><b>A</b>{a}</span>
              <span><b>B</b>{b}<Check size={16}/></span>
            </div>
            <div>
              <h3>{title}</h3>
              <p>{body}</p>
              {i === 2 && (
                <figure className="cd-comparison" aria-label="浮层遮挡与修复后的截图示意">
                  <div><small>浮层遮挡 · 示意</small><mark>example.org/night</mark></div>
                  <ArrowRight size={16}/>
                  <div><small>成图复核 · 示意</small><mark>example.org/night</mark></div>
                </figure>
              )}
            </div>
          </li>
        ))}
      </ol>

      <div className="cd-bottom-evidence cd-glass">
        <button
          ref={thumbRef}
          type="button"
          className="cd-shot-trigger cd-shot-thumb"
          onClick={(e: MouseEvent<HTMLButtonElement>) => onZoom(e.currentTarget)}
          aria-label="打开完整 ChatGPT 真实命中留证大图"
        >
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img
            src={withBasePath(EVIDENCE_IMG)}
            alt="ChatGPT 真实命中标绿留证样图缩略预览"
            width={1600}
            height={1272}
            decoding="async"
          />
          <span className="cd-shot-badge">
            <ZoomIn size={14} aria-hidden="true" />
            点击放大
          </span>
        </button>
        <div className="cd-bottom-evidence-copy">
          <span className="cd-track-label"><FileImage size={15} /> 真实交付留证样图</span>
          <h3>自动识别命中来源并完成原生标绿</h3>
          <p>
            工具在真实 ChatGPT 网页端命中目标文章后，自动高亮对应的来源标题与完整 URL，保留页面侧栏、来源清单与底部对话窗口结构，折叠冗长中段便于直接放进客户月报与复盘文档。
          </p>
          <button type="button" className="cd-open-shot-btn" onClick={() => onZoom(thumbRef.current)}>
            <ZoomIn size={15} aria-hidden="true" />
            打开高清原图查看
          </button>
        </div>
      </div>

      <div className="cd-boundary cd-glass">
        <h3><ShieldCheck/>使用与合规边界</h3>
        <dl>
          <div><dt>证据口径</dt><dd>留证只说明特定提问在当时会话、时间与地区下是否触发 AI 引用，不夸大成自然搜索排名，也不虚构业务转化。</dd></div>
          <div><dt>合规接管</dt><dd>遇到外部平台人机验证时立即停机交由人工处理，绝不做违规绕过，确保团队账号与数据安全。</dd></div>
          <div><dt>平台支持</dt><dd>Mac 端已完整用于一线实战，Windows 多环境适配按团队使用场景持续跟进。</dd></div>
        </dl>
      </div>
      <a className="cd-return" href="#workbench">回到交互演播台 <ArrowUpRight size={16}/></a>
    </section>
  );
}

function EvidenceLightbox({
  open,
  originEl,
  onClose,
}: {
  open: boolean;
  originEl: HTMLElement | null;
  onClose: () => void;
}) {
  const [rendered, setRendered] = useState(open);
  const [phase, setPhase] = useState<'entering' | 'open' | 'closing'>('entering');
  const [zoomed, setZoomed] = useState(false);
  const cardRef = useRef<HTMLDivElement>(null);
  const bodyRef = useRef<HTMLDivElement>(null);
  const closeBtnRef = useRef<HTMLButtonElement>(null);

  const computeFlip = () => {
    const card = cardRef.current;
    if (!card || !originEl) return null;
    const src = originEl.getBoundingClientRect();
    const dst = card.getBoundingClientRect();
    if (!src.width || !dst.width) return null;
    const dx = src.left + src.width / 2 - (dst.left + dst.width / 2);
    const dy = src.top + src.height / 2 - (dst.top + dst.height / 2);
    const sx = Math.max(0.28, Math.min(0.95, src.width / dst.width));
    const sy = Math.max(0.28, Math.min(0.95, src.height / dst.height));
    return `translate3d(${dx.toFixed(1)}px, ${dy.toFixed(1)}px, 0) scale(${sx.toFixed(4)}, ${sy.toFixed(4)})`;
  };

  useEffect(() => {
    if (open) {
      setRendered(true);
      setZoomed(false);
      setPhase('entering');
    } else if (rendered) {
      const reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
      const card = cardRef.current;
      if (reduced || !card) {
        setRendered(false);
        return;
      }
      setPhase('closing');
      const backTransform = computeFlip() || 'translate3d(0, 14px, 0) scale(0.94)';
      card.style.transition = 'transform 260ms cubic-bezier(0.32, 0.72, 0, 1), opacity 220ms ease';
      card.style.transform = backTransform;
      card.style.opacity = '0';
      const timer = window.setTimeout(() => setRendered(false), 270);
      return () => window.clearTimeout(timer);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open]);

  useLayoutEffect(() => {
    if (!rendered || !open) return;
    const card = cardRef.current;
    if (!card) return;
    const reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    if (reduced) {
      card.style.transition = 'none';
      card.style.transform = 'none';
      card.style.opacity = '1';
      setPhase('open');
      closeBtnRef.current?.focus();
      return;
    }
    // FLIP: First (origin thumbnail rect) -> Invert -> Play with spring curve
    const invert = computeFlip() || 'translate3d(0, 18px, 0) scale(0.93)';
    card.style.transition = 'none';
    card.style.transform = invert;
    card.style.opacity = '0.35';
    card.getBoundingClientRect(); // commit inverted frame
    const raf = requestAnimationFrame(() => {
      card.style.transition = 'transform 360ms cubic-bezier(0.22, 1, 0.36, 1), opacity 240ms ease';
      card.style.transform = 'translate3d(0, 0, 0) scale(1)';
      card.style.opacity = '1';
      setPhase('open');
      closeBtnRef.current?.focus();
    });
    return () => cancelAnimationFrame(raf);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [rendered, open]);

  useEffect(() => {
    if (!rendered) return;
    const onKey = (e: globalThis.KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [rendered, onClose]);

  if (!rendered || typeof document === 'undefined') return null;

  return createPortal(
    <div
      className="cd-lightbox-overlay"
      data-phase={phase}
      role="dialog"
      aria-label="ChatGPT 真实命中留证大图预览"
      onClick={(event) => {
        if (event.target === event.currentTarget) onClose();
      }}
    >
      {/* data-lenis-prevent isolates wheel scroll inside the image card while mouse outside still glides the page */}
      <div ref={cardRef} className="cd-lightbox-card" data-lenis-prevent>
        <div className="cd-lightbox-bar">
          <div>
            <strong>ChatGPT 真实命中高亮留证样图</strong>
            <span>{zoomed ? '1:1 细节模式 · 鼠标在图内优先滚动，移出图外可滑动网页' : '完整全景适应 · 点击图片或右侧按钮可放大查看 1:1 细节'}</span>
          </div>
          <div className="cd-lightbox-actions">
            <button
              type="button"
              className="cd-lightbox-zoom-btn"
              onClick={() => {
                setZoomed((z) => !z);
                if (bodyRef.current) bodyRef.current.scrollTop = 0;
              }}
            >
              {zoomed ? <Minimize2 size={14} aria-hidden="true" /> : <Maximize2 size={14} aria-hidden="true" />}
              {zoomed ? '适应全图' : '放大 1:1 细节'}
            </button>
            <button ref={closeBtnRef} type="button" onClick={onClose} aria-label="关闭大图预览">
              <X size={16} aria-hidden="true" />
              关闭
            </button>
          </div>
        </div>
        <div
          ref={bodyRef}
          className="cd-lightbox-body"
          data-zoomed={zoomed}
          data-lenis-prevent
        >
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img
            src={withBasePath(EVIDENCE_IMG)}
            alt="Citation Desk 自动生成的 ChatGPT 真实引用命中标绿留证大图"
            width={1600}
            height={1272}
            onClick={() => setZoomed((z) => !z)}
            title={zoomed ? '点击恢复完整全图' : '点击放大 1:1 细节'}
          />
        </div>
      </div>
    </div>,
    document.body,
  );
}

export default function CitationDeskExperience({ project, prev, next }: ExperienceProps) {
  const [playing, setPlaying] = useState<boolean | null>(null);
  const [lightboxOpen, setLightboxOpen] = useState(false);
  const [lightboxOrigin, setLightboxOrigin] = useState<HTMLElement | null>(null);
  const still = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    const query = window.matchMedia('(prefers-reduced-motion: reduce)');
    const sync = () => setPlaying(!query.matches);
    sync();
    query.addEventListener('change', sync);
    return () => query.removeEventListener('change', sync);
  }, []);

  // Freeze the visible constellation on manual pause without changing the shared frame loop.
  useEffect(() => {
    const frame = still.current;
    if (!frame || playing !== false || window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    const stars = frame.closest('article')?.parentElement?.querySelector<HTMLCanvasElement>('[data-testid="detail-constellation"]');
    if (!stars) return;
    frame.width = stars.width;
    frame.height = stars.height;
    frame.getContext('2d')?.drawImage(stars, 0, 0);
  }, [playing]);
  const motion = { playing: !!playing, toggle: () => setPlaying(value => !value) };
  const openLightbox: OpenLightboxFn = (originEl) => {
    setLightboxOrigin(originEl ?? null);
    setLightboxOpen(true);
  };

  return (
    <article data-project-slug={project.slug} data-bg={getThemePreset(project.theme).bg} data-accent={project.accentColor} className="relative z-10 min-h-screen overflow-x-clip pt-24 sm:pt-28 cd-site">
      <canvas className="cd-still" ref={still} aria-hidden="true"/>
      <div className="cd-wrap" data-playing={playing}>
        <section id="workbench" aria-labelledby="cd-title">
          <header className="cd-launch">
            <h1 id="cd-title"><DeskMark/><span>Citation Desk</span></h1>
            <p>面向多平台 AI 引用核验的自动采集、<span>高亮留证与团队提效工作台</span></p>
          </header>
          <Desktop motion={motion} video={project.video} onZoom={openLightbox}/>
          <dl className="cd-metrics">
            {metrics.map(([metric, unit, label, detail]) => (
              <div key={label}><dt>{label}</dt><dd>{metric}{unit && <span>{unit}</span>}</dd><dd>{detail}</dd></div>
            ))}
          </dl>
        </section>
        <ChapterNav motion={motion}/>
        <Origin/>
        <Architecture motion={motion}/>
        <Tradeoffs onZoom={openLightbox}/>
      </div>
      <EvidenceLightbox open={lightboxOpen} originEl={lightboxOrigin} onClose={() => setLightboxOpen(false)} />
      <ExperienceFooterNav project={project} prev={prev} next={next} />
    </article>
  );
}
