'use client';

import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import {
  ArrowDownRight, ArrowRight, BookOpen, Check, Cpu, FolderOpen, Monitor,
  Pause, Play, ScanLine, SquarePen, Usb,
} from 'lucide-react';
import { ExperienceFooterNav, type ExperienceProps } from '../ExperienceFooterNav';
import { getThemePreset } from '@/content/themes';
import './styles.css';

const chapters = [
  ['usb-demo', '交互演示'],
  ['usb-observation', '用户观察'],
  ['usb-blueprint', '体验设计'],
  ['usb-decisions', '产品取舍'],
] as const;

const steps = [
  {
    title: '插入即识别', icon: Usb, label: 'CONNECT',
    text: '把 U 盘插入 Windows 电脑，打开盘里的安装器。从这里开始，只需要认准这一个入口。',
  },
  {
    title: '环境自动检测与初始化', icon: Cpu, label: 'INITIALIZE',
    text: '安装器检查这台电脑，准备好缺少的组件。看着中文进度提示，等它告诉你下一步做什么。',
  },
  {
    title: '开箱进入创作', icon: SquarePen, label: 'CREATE',
    text: '打开创作工作区，写下第一个想法。比如，帮我把这一学期的照片按拍摄日期分进文件夹。',
  },
];

const specs = [
  ['起步体验', '5 分钟', '新手手动配置平均耗时约 3–6 小时，争取把排错的时间还给创作。'],
  ['零概念引导', '3 步', '插入、等待、开始。无需先弄懂环境变量、终端和依赖。'],
  ['已封装交付', 'Windows', '首期完成实机封装与发布，同步梳理了 macOS 的兼容性。'],
  ['本地环境', '离线便携', '把安装所需的核心组件随盘带走，网络不稳也能准备环境。'],
];

const observations = [
  {
    title: '教程预设了“你懂电脑”',
    text: '不少教程和脚本是开发者写给开发者的。第一步还能对着截图点，第二步弹出的窗口换了个样子，或者终端多出一行红字，照着做的人就停住了。教程说“继续”，他却不知道上一步算不算成功。',
    need: '先告诉我，这一步做对了吗？',
  },
  {
    title: '环境差异像走迷宫',
    text: '同一条命令，换台电脑就可能走向另一条岔路。系统版本不同，文件夹没有写入权限，旧组件和新版本又互相冲突。每搜一次答案，还会多出几个陌生名词。人还没走到 AI 的入口，就已经累了。',
    need: '能不能替我看看这台电脑？',
  },
  {
    title: '文件在云端，心里没底',
    text: '在线环境省去了安装，网络一断，眼前的工作也跟着停下来。下次打开浏览器，还得记得用哪个账号、去哪里找项目。想把文件放回自己熟悉的文件夹，又绕回了本地配置这道坎。',
    need: '明天再打开，去哪里找我的文件？',
  },
];

const blueprint = [
  {
    label: '检测系统', icon: ScanLine, title: '检测系统与基础运行时',
    before: '先查系统版本，再打开终端逐条输入检测命令。屏幕上跳出一串版本号，还得自己判断它们能不能一起用。',
    after: '打开安装器，由它检查系统和已有的运行环境。能直接使用的就保留，缺少的交给下一步准备。用户只需知道这台电脑能否继续。',
    prompt: '正在检查这台电脑，请稍候',
  },
  {
    label: '准备环境', icon: FolderOpen, title: '自动准备隔离目录与依赖',
    before: '在几个下载页之间来回跳转，选版本、选路径、改设置。电脑里已经装过同类工具时，最怕一次覆盖，连原来的项目也打不开。',
    after: '从盘里取出配套的离线组件，自动准备独立的工作目录。把这次创作要用的东西放在一起，减少与原有环境互相干扰的机会。',
    prompt: '正在为你准备独立的工作文件夹',
  },
  {
    label: '反馈进度', icon: Cpu, title: '用中文讲清每一步进度',
    before: '安装窗口里一行行英文快速滚过，忽然又停住。等了半天，不知道该关掉重来，还是哪儿有个按钮没点。',
    after: '把过程拆成看得懂的中文状态。完成的项目打勾，正在处理的项目高亮。需要等待时就明说，让人敢把手从鼠标上移开。',
    prompt: '检查已完成，正在准备创作工具',
  },
  {
    label: '生成说明', icon: BookOpen, title: '自动生成可视使用说明书',
    before: '好不容易装完了，桌面多了几个图标。想再做一遍，只好翻回聊天记录，重新找到那篇几十屏长的教程。',
    after: '在本地生成图文说明，把从哪里打开、文件放在哪里、下次怎么回来排在最前面。第一次有人带着走，第二次自己就能找到路。',
    prompt: '使用说明已生成，随时可以回来查看',
  },
  {
    label: '进入创作', icon: SquarePen, title: '一键拉起创作工作区',
    before: '看到安装成功后，还要自己找编辑器、建目录、打开项目。明明每一步都完成了，眼前却连一个能写下想法的地方都没有。',
    after: '在引导的最后留一个明确的入口，直接打开创作工作区。把光标交还给用户，让他做的第一个决定跟自己的作品有关。',
    prompt: '准备好了，开始创作吧',
  },
];

const decisions = [
  {
    a: '写一套截图教程', b: '做成一键封装的 U 盘',
    why: '截图容易写，也方便分享。可每多一张图，就多一次让新手判断“我的界面和它一样吗”的机会。我愿意多花时间做封装。与其教用户怎么走迷宫，不如直接把他们送到起点。',
  },
  {
    a: '打开浏览器，用在线 IDE', b: '把工作环境带在身边',
    why: '网络稳定时，发一个网址确实更快。选本地方案，就得承担适配不同电脑的成本。换来的是网络不稳时依然能准备工具，写下的文件也在自己手里。对第一次做出东西的人，这份拥有感很重要。',
  },
  {
    a: '一次装齐全家桶', b: '先跑稳一条核心工具链',
    why: '工具越多，版本之间要验证的组合就越多。一项可选功能出了问题，也可能挡住所有人的第一次启动。我把选择留到用户有具体需求以后，先保证从插入到打开工作区这条路走得通。',
  },
];

// The same measured thumb follows links and buttons, including after fonts load.
function Indicator({ active }: { active: number }) {
  const ref = useRef<HTMLSpanElement>(null);
  useLayoutEffect(() => {
    const thumb = ref.current!;
    const track = thumb.parentElement!;
    const items = track.querySelectorAll<HTMLElement>('a, button');
    const item = items[active]!;
    const measure = () => {
      thumb.style.width = item.offsetWidth + 'px';
      thumb.style.transform = `translate3d(${item.offsetLeft}px, 0, 0)`;
    };
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(track);
    items.forEach(element => observer.observe(element));
    return () => observer.disconnect();
  }, [active]);

  return <span className="usb-indicator" aria-hidden ref={ref} />;
}

function ChapterNav() {
  const [active, setActive] = useState(0);
  useEffect(() => {
    const pages = chapters.map(([id]) => document.getElementById(id)!);
    let observer: IntersectionObserver;
    const watch = () => {
      observer?.disconnect();
      const line = Math.max(162, Math.round(window.innerHeight * 0.32));
      const sync = () => {
        const count = pages.filter(page => page.getBoundingClientRect().top <= line).length;
        setActive(Math.max(0, count - 1));
      };
      observer = new IntersectionObserver(sync, {
        rootMargin: `-${line - 1}px 0px ${line - window.innerHeight}px 0px`,
      });
      pages.forEach(page => observer.observe(page));
      sync();
    };
    watch();
    window.addEventListener('resize', watch);
    return () => {
      observer.disconnect();
      window.removeEventListener('resize', watch);
    };
  }, []);

  return (
    <nav className="usb-nav" aria-label="手册章节">
      <div className="usb-brand">
        <svg width="36" height="32" viewBox="0 0 36 32" fill="currentColor" aria-hidden>
          <path d="M0 3h9v17l4.5 2.6L18 20V3h9v21l-13.5 8L0 24zM30 3h6v21h-6z" />
        </svg>
        <span>AI USB<small>PRODUCT MANUAL</small></span>
      </div>
      <div className="usb-track usb-links">
        <Indicator active={active} />
        {chapters.map(([id, label], i) => (
          <a key={id} href={'#' + id} aria-current={active === i ? 'location' : undefined}>
            <span>0{i + 1}</span>{label}
          </a>
        ))}
      </div>
      <div className="usb-barcode" aria-hidden />
    </nav>
  );
}

function Hardware({ step }: { step: number }) {
  return (
    <svg
      className="usb-hardware"
      viewBox="0 0 660 400"
      fill="none"
      aria-label="橙色 U 盘沿接口方向插入主机，主机指示灯显示当前步骤"
      role="img"
    >
      <defs>
        <clipPath id="usb-port-plane">
          <path d="M0 -151 503 139V162L660 252V400H0Z" />
        </clipPath>
        <linearGradient id="usb-top" x2=".8" y2="1">
          <stop stopColor="#ffad52" />
          <stop offset=".48" stopColor="#ff7e21" />
          <stop offset="1" stopColor="#ef5d0d" />
        </linearGradient>
        <linearGradient id="usb-side">
          <stop stopColor="#c34a0c" />
          <stop offset=".22" stopColor="#eb620e" />
          <stop offset=".39" stopColor="#be4006" />
          <stop offset="1" stopColor="#9a3405" />
        </linearGradient>
        <linearGradient id="usb-metal" x2="0" y2="1">
          <stop stopColor="#9d9a91" />
          <stop offset=".45" stopColor="#fdfaf0" />
          <stop offset=".8" stopColor="#c8c6bc" />
          <stop offset="1" stopColor="#eeece0" />
        </linearGradient>
        <linearGradient id="usb-case" x2=".8" y2=".5">
          <stop stopColor="#f6f0e4" />
          <stop offset="1" stopColor="#c4baaa" />
        </linearGradient>
        <pattern id="usb-knurl" width="6" height="6" patternUnits="userSpaceOnUse">
          <path d="M1 0V6" stroke="#6f2406" strokeWidth="2" />
          <path d="M3 0V6" stroke="#ffd497" />
        </pattern>
        <filter id="usb-shadow" x="-35%" y="-60%" width="190%" height="240%">
          <feGaussianBlur stdDeviation="9" />
        </filter>
      </defs>
      <g stroke="#8f7c68" strokeWidth=".8" strokeDasharray="4 5">
        <path d="M0 285 575 20M0 360 660 56M36 225 259 353M300 75 600 248" />
      </g>
      <path d="m361 203 299-135v310z" fill="#674627" opacity=".18" filter="url(#usb-shadow)" />
      <path d="M365 30 480-22H690v224Z" fill="#fdfbf5" stroke="#776d5e" />
      <g stroke="#9d907c" strokeWidth="1">
        {Array.from({ length: 8 }, (_, i) => (
          <path key={i} d={`M${473 + i * 10} ${41 + i * 5.75}l135-62`} />
        ))}
      </g>
      <g transform="matrix(1 .575 0 1 365 30)">
        <rect width="330" height="170" rx="9" fill="url(#usb-case)" stroke="#716859" strokeWidth="1.4" />
        <path d="M1 160H330M1 163H330" stroke="#a79c8e" />
        <path d="M2 155V9Q2 2 9 2H320M1 164H330" stroke="#fff9ef" strokeWidth="2" />
        <text x="64" y="78" fill="#625748" fontSize="11" fontFamily="monospace" letterSpacing="2">USB / A</text>
        <g fill="#524939">
          {Array.from({ length: 3 }, (_, i) => (
            <rect key={i} x={232 + i * 9} y="130" width="6" height="5" rx="1"
              fill={i <= step ? '#c6540a' : '#9e9380'} />
          ))}
        </g>
        {[16, 269].map((x) => (
          <g key={x} transform={`translate(${x} 18)`}>
            <circle r="7" fill="#aaa296" stroke="#f9f2e6" /><circle r="5.4" stroke="#786e61" />
            <path d="m-3 0h6M0-3v6" stroke="#494136" strokeWidth="2" />
          </g>
        ))}
        <rect x="62" y="21" width="91" height="39" rx="5" fill="#fffdf4" stroke="#9b958e" />
        <rect x="65" y="23" width="85" height="33" rx="3" fill="#211e1c" />
        <path d="M70 31H144V39H70Z" fill="#797268" />
        <path d="M79 33h56" stroke="#d8ab56" strokeDasharray="7 9" strokeWidth="3" />
        {Array.from({ length: 12 }, (_, i) => (
          <rect
            key={i}
            x={19 + i * 11}
            y="96"
            width="5"
            height="39"
            rx="2.5"
            fill="#675f53"
            stroke="#f4eee1"
          />
        ))}
        <g transform="translate(216 75)">
          <rect
            x="-40"
            y="-40"
            width="80"
            height="80"
            rx="10"
            fill="#302e26"
            stroke="#fbf8ef"
            strokeWidth="2"
          />
          <g key={step} className="usb-glide" stroke="#ff9e42" strokeWidth="4" strokeLinecap="round" strokeLinejoin="round">
            {step === 0 ? (
              <path d="M-18-13 0 0l-18 13M7 14h13" />
            ) : step === 1 ? (
              <g className="usb-chip">
                <rect x="-15" y="-15" width="30" height="30" rx="3" />
                <path d="M-7-23v8m14-8v8M-7 15v8m14-8v8M-23-7h8m-8 14h8M15-7h8m-8 14h8" />
              </g>
            ) : (
              <path d="m-21 0 14 14 29-32" />
            )}
          </g>
          <circle className="usb-led" cy="58" r="5" fill="#ff741f" stroke="#914214" />
        </g>
      </g>
      <g strokeWidth="2.3" strokeLinejoin="round">
        <path
          id="usb-wire"
          d="M394 169l38 22v47l36 21v31l52 30h90M370 185l36 21v46l39 23v29l53 31h112M350 200l34 20v45l38 22v28l60 35h128"
          stroke="#c7ae8e"
        />
        <use href="#usb-wire" className="usb-pulse" stroke="#eb660f" strokeWidth="4" />
        {[320, 335, 350].map((y) => (
          <circle key={y} cx="613" cy={y} r="4" fill="#fa862e" stroke="#b45309" />
        ))}
      </g>
      <g clipPath="url(#usb-port-plane)">
        <g className="usb-drive" data-docked={step !== 0}>
          <g transform="translate(165 195)">
            <path
              d="m-5 69 250-115 112 64L99 136Z"
              fill="#653918"
              opacity=".28"
              filter="url(#usb-shadow)"
            />
            <g transform="translate(250 -115)">
              <g transform="matrix(1 -.46 .8 .46 0 8)">
                <rect
                  y="20"
                  width="80"
                  height="90"
                  rx="2"
                  fill="url(#usb-metal)"
                  stroke="#635b52"
                  strokeWidth="1.3"
                />
                <path d="M40 33h18v16H40zm0 47h18v16H40z" fill="#3f3b35" />
                <path d="M4 65h76M66 21v89" stroke="#857e71" strokeWidth=".85" />
              </g>
              <path d="m88 58 80-37v23L88 81z" fill="#888278" stroke="#4b473f" />
            </g>
            <path
              d="M10 0 22-10 228-105 343-58V-14Q343-4 332 1L126 96Q104 106 86 96L18 56Q10 51 10 46Z"
              fill="url(#usb-side)"
              stroke="#8b360d"
            />
            <g transform="matrix(1 -.46 .8 .46 0 0)">
              <rect
                width="250"
                height="130"
                rx="22"
                fill="url(#usb-top)"
                stroke="#a13d08"
                strokeWidth="1.8"
              />
              <rect x="3" y="3" width="244" height="124" rx="20" stroke="#ffbd7e" strokeWidth="1.8" />
              <rect
                x="17"
                y="17"
                width="22"
                height="96"
                rx="11"
                fill="#8d350e"
                stroke="#ffc47f"
                strokeWidth="2"
              />
              <rect x="23" y="22" width="14" height="86" rx="7" fill="#43210d" />
              <rect x="56" y="19" width="32" height="92" rx="2" fill="url(#usb-knurl)" opacity=".65" />
              <g fill="#342315" fontFamily="Helvetica Neue, sans-serif" fontWeight="bold">
                <text x="109" y="80" fontSize="69" letterSpacing="-4">
                  AI
                </text>
                <text x="113" y="99" fontSize="12" letterSpacing="2">
                  INSTALLER
                </text>
              </g>
              <path d="M210 4v122M5 24v83q0 17 19 17h175" stroke="#ffca8a" strokeWidth="1.5" opacity=".7" />
              <path d="M212 3v124" stroke="#b94a08" strokeWidth="2" />
              <rect x="226" y="42" width="7" height="46" rx="3" fill="#6f300d" />
              <rect className="usb-led" x="227" y="44" width="5" height="42" rx="2" fill="#fffad9" />
            </g>
          </g>
        </g>
      </g>
      <g stroke="#ae4c09" strokeWidth="2" className="usb-guide">
        <path d="m57 191 72-33m-16-4 16 4-7 15" />
        <path d="m47 196-8 4m-7 3-8 4" />
      </g>
      <g stroke="#3b3024" strokeWidth="1.2">
        <path d="M224 183 124 125H39" />
        <circle cx="224" cy="183" r="3" fill="#3b3024" />
        <path d="m295 218 57 33v104h-79" />
        <circle cx="295" cy="218" r="3" fill="#3b3024" />
      </g>
      <g fontSize="14" letterSpacing="1" fill="#44372b" fontFamily="monospace">
        <text x="39" y="117">
          AI USB DRIVE
        </text>
        <text x="275" y="374">
          FIG. 01–{step + 1}
        </text>
      </g>
    </svg>
  );
}


function Demo() {
  const [{ index, direction }, setStep] = useState({ index: 0, direction: 1 });
  const [playing, setPlaying] = useState(false);
  const step = steps[index]!;
  useEffect(() => {
    const preference = window.matchMedia('(prefers-reduced-motion: reduce)');
    const sync = () => setPlaying(!preference.matches);
    sync();
    preference.addEventListener('change', sync);
    return () => preference.removeEventListener('change', sync);
  }, []);

  useEffect(() => {
    if (!playing) return;
    const timer = window.setInterval(() => {
      setStep(current => ({ index: (current.index + 1) % steps.length, direction: 1 }));
    }, 5600);
    return () => window.clearInterval(timer);
  }, [playing]);

  return (
    <section id="usb-demo" className="usb-sheet usb-cover" aria-labelledby="usb-title"
      data-playing={playing} data-direction={direction}>
      <div className="usb-spread">
        <header className="usb-title">
          <p className="usb-eyebrow"><span>01</span> 即插即用交互演示台</p>
          <h1 id="usb-title">AI U 盘<br />一键部署方案<i /></h1>
          <p className="usb-thesis">让 AI 编程与工具创作，<br />跳过 3 小时的环境报错，<br /><strong>从 5 分钟开始。</strong></p>
          <div className="usb-byline">葛仁佑 <span>/</span> 柚子 <span>·</span> 产品设计与封装验证</div>
        </header>
        <figure className="usb-figure usb-grid">
          <figcaption className="usb-mono"><i /> 0{index + 1} / {step.label}</figcaption>
          <Hardware step={index} />
          <button type="button" className="usb-play" onClick={() => setPlaying(value => !value)}>
            {playing ? <Pause size={12} fill="currentColor" /> : <Play size={12} fill="currentColor" />}
            {playing ? '暂停' : '播放'}演示
          </button>
        </figure>
      </div>
      <div className="usb-track usb-switch" role="group" aria-label="即插即用演示步骤">
        <Indicator active={index} />
        {steps.map(({ title, icon: Icon }, i) => (
          <button key={title} type="button" aria-pressed={i === index} onClick={() => {
            setPlaying(false);
            setStep({ index: i, direction: i < index ? -1 : 1 });
          }}>
            <span>0{i + 1}</span><strong>{title}</strong><Icon strokeWidth={1.6} aria-hidden />
          </button>
        ))}
      </div>
      <div className="usb-instruction" aria-live={playing ? 'off' : 'polite'}>
        <b className="usb-mono">STEP 0{index + 1}</b>
        <p key={index} className="usb-glide">{step.text}</p>
      </div>
      <dl className="usb-specs">
        {specs.map(([name, metric, detail], i) => (
          <div key={name}>
            <dt><span>/ 0{i + 1}</span>{name}</dt>
            <dd>{metric}</dd>
            <dd>{detail}</dd>
          </div>
        ))}
      </dl>
    </section>
  );
}

function Folio({ number, label }: { number: 2 | 3 | 4; label: string }) {
  return (
    <div className="usb-folio">
      <p className="usb-eyebrow"><span>0{number}</span>{chapters[number - 1]![1]}</p>
      <i aria-hidden /><span className="usb-mono">{label}</span>
    </div>
  );
}

// Three plates share the same drafting axes and highlight the point of friction.
function ObservationPlate({ index }: { index: number }) {
  return (
    <svg viewBox="0 0 280 158" className="usb-plate" fill="none" stroke="currentColor"
      strokeWidth="1.6" strokeLinejoin="round" strokeLinecap="round" aria-hidden>
      <path d="m14 104 194-95M53 35l196 96M26 84l134 66 93-46" stroke="#bcab96" strokeDasharray="3 5" />
      {index === 0 ? (
        <>
          <g transform="matrix(1 .46 0 1 66 10)">
            <rect x="-5" y="4" width="106" height="86" rx="4" fill="#d5c9b7" />
            <rect width="106" height="86" rx="4" fill="#fffaf0" />
            <path d="M0 17h106M9 8h2m5 0h2m5 0h2" strokeWidth="2" />
            <path d="M12 26h32v48H12z" fill="#eee2cf" />
            <path d="M53 29h39M53 38h27M53 47h33M53 56h22M53 65h39" />
            <path d="M19 39h18m-18 8h11m-11 8h14" stroke="#bf550d" />
          </g>
          <g transform="matrix(1 -.46 0 1 143 83)">
            <rect x="4" y="3" width="77" height="52" rx="4" fill="#c47438" />
            <rect width="77" height="52" rx="4" fill="#ff8b36" />
            <path d="M0 11h77M13 22l11 8-11 8m18 0h12M63 21v11m0 7v1" strokeWidth="3" />
          </g>
        </>
      ) : index === 1 ? (
        <>
          {[81, 55, 29].map((y, i) => (
            <g key={y} transform={`translate(${i === 1 ? 45 : 64} ${y})`}>
              <path d="M0 32v9l83 39 74-35v-9" fill="#cfbfa9" />
              <path d="M0 32 74-3l83 39-74 35z" fill={i === 1 ? '#ff8b36' : '#fff8eb'} />
              <path d="M83 71v9M9 41l13 6m4 2 3 1" />
            </g>
          ))}
          <path d="m96 59 42-20 20 10-30 14 37 18m-54-15 27-13m12 6 23-11m-20 17 34-16m-21 23 30-14" />
          <path d="M149 10v18m-5-6 5 6 5-6M86 82V46" stroke="#ba5107" strokeDasharray="3 3" />
        </>
      ) : (
        <>
          <g transform="matrix(1 .46 0 1 61 65)">
            <path d="M14 0C-9 0-7-28 10-34c-1-29 33-40 44-14 13-4 20 4 21 15 24 3 21 33 2 33Z" fill="#d8cbbb" />
            <path d="M20-4C-3-4-1-32 16-38c-1-29 33-40 44-14 13-4 20 4 21 15 24 3 21 33 2 33Z" fill="#fffaf1" />
            <path d="M40-35v19m-8-8 8 8 8-8" />
          </g>
          <path d="M105 88v22l20 10m18 9 19 9 33-16" strokeDasharray="4 4" />
          <path d="m127 130 13-12m-12 0 12 12" stroke="#c95307" strokeWidth="3" />
          <g transform="matrix(1 -.46 0 1 159 91)">
            <path d="M0 0h24l9 9h38v46H0Z" fill="#dc681a" />
            <path d="M8 19h72l-9 36H0Z" fill="#ff9b4d" />
            <path d="M15 26h28m-30 6h16" />
          </g>
        </>
      )}
    </svg>
  );
}

function Observations() {
  return (
    <section className="usb-sheet" id="usb-observation" aria-labelledby="usb-question">
      <Folio number={2} label="FIELD NOTES" />
      <h2 id="usb-question">为什么零基础用户<br />还没开始就放弃了？</h2>
      <p className="usb-intro">我留意到，身边非计算机专业的同学想试试 AI 编程时，往往已经有了一个很具体的点子。可坐到电脑前，最先要回答的却是几个自己从没想过的问题。我顺着他们停下来的地方，往回看了三步。</p>
      <div className="usb-notes">
        {observations.map(({ title, text, need }, i) => (
          <div key={title}>
            <div className="usb-grid"><span className="usb-mono">0{i + 1}</span><ObservationPlate index={i} /></div>
            <h3>{title}</h3>
            <p>{text}</p>
            <strong><ArrowDownRight size={17} aria-hidden />{need}</strong>
          </div>
        ))}
      </div>
      <blockquote className="usb-quote">
        <span aria-hidden>“</span>
        <p>好工具不该先考倒使用者。</p>
        <small>我的设计起点</small>
      </blockquote>
    </section>
  );
}

function Layers({ active }: { active: number }) {
  return (
    <svg className="usb-layers" viewBox="0 0 400 360" fill="none" aria-hidden>
      <g stroke="#b19e82" strokeDasharray="4 4">
        <path d="M34 88v211M153 34v220M266 85v210M147 141v210M6 289l145 68 148-71M14 79l144-68 129 61" />
      </g>
      {blueprint.map(({ label, icon: Icon }, i) => (
        <g key={label} transform={`translate(34 ${84 + (4 - i) * 49})`} data-selected={active === i}>
          <g className="usb-layer" stroke="currentColor" strokeWidth="1.45" strokeLinejoin="round">
            <path d="M0 0v9l112 56 120-59V-3Z" fill="var(--usb-edge)" />
            <path d="M0 0 120-59 232-3 112 56Z" fill="var(--usb-face)" />
            <path d="M112 56v9M16 12l17 9m4 2 5 2M200 17l19-9" />
            <g transform="matrix(1 .5 -1 .5 113 -31)">
              <rect width="62" height="62" rx="9" />
              <Icon x="10" y="10" width="42" height="42" strokeWidth={1.4} />
              <path d="M-22 9H-9M-22 22H-9M-22 35H-9M-22 48H-9M71 9h13m-13 13h13m-13 13h13m-13 13h13" />
            </g>
          </g>
          <path d="M216-7h25l16-16h69" stroke="currentColor" />
          <circle cx="216" cy="-7" r="3" fill="currentColor" />
          <text x="260" y="-30" fontSize="15" fill="currentColor">0{i + 1} {label}</text>
        </g>
      ))}
    </svg>
  );
}

function Blueprint() {
  const [{ index, direction }, select] = useState({ index: 0, direction: 1 });
  const stage = blueprint[index]!;
  return (
    <section className="usb-sheet" id="usb-blueprint" aria-labelledby="usb-process">
      <Folio number={3} label="ONBOARDING" />
      <h2 id="usb-process">藏在 U 盘背后的 <em>5 步</em>体验设计</h2>
      <p className="usb-intro">用户只经历三步。我把中间那段看似简单的“等一会儿”拆开，逐项判断哪些事电脑能代劳，哪些事必须说给人听。切换下方步骤，可以对照同一件事原来要怎么做，现在又由谁来做。</p>
      <div className="usb-track usb-selector" role="group" aria-label="选择体验设计步骤">
        <Indicator active={index} />
        {blueprint.map(({ label }, i) => (
          <button key={label} type="button" aria-pressed={index === i}
            onClick={() => select({ index: i, direction: i < index ? -1 : 1 })}>
            <span>0{i + 1}</span>{label}
          </button>
        ))}
      </div>
      <div className="usb-cutaway" data-direction={direction}>
        <figure className="usb-grid">
          <Layers active={index} />
          <figcaption className="usb-mono">FIG. 03 / 封装分层示意</figcaption>
        </figure>
        <div aria-live="polite" aria-atomic="true">
          <div key={index} className="usb-glide">
            <h3>{stage.title}</h3>
            <h4><span>A</span>传统新手配置路径</h4>
            <p>{stage.before}</p>
            <h4><span>B</span>AI U 盘即插即用路径</h4>
            <p>{stage.after}</p>
            <div className="usb-message"><stage.icon size={19} aria-hidden />{stage.prompt}</div>
          </div>
        </div>
      </div>
      <div className="usb-annotation">
        <b>界面上少说什么？</b>
        <p>环境变量、PATH、依赖冲突，这些问题依然要解决。降低门槛的办法是把复杂度收到封装层里，保留完整的工具能力。留给人的那一行字，应该说清楚现在发生了什么，以及接下来要不要动手。</p>
      </div>
    </section>
  );
}

function Decisions() {
  return (
    <section className="usb-sheet" id="usb-decisions" aria-labelledby="usb-choices">
      <Folio number={4} label="DESIGN DECISIONS" />
      <h2 id="usb-choices">关键产品取舍与坦诚边界</h2>
      <p className="usb-intro">做这个小工具时，我反复拿同一个问题来衡量方案。假如今天只有一个晚上可以试试 AI，哪种选择能让一个零基础的人，在合上电脑之前，留下第一份自己的作品？</p>
      <div className="usb-decisions">
        {decisions.map(({ a, b, why }, i) => (
          <div key={a}>
            <span className="usb-mono">取舍 / 0{i + 1}</span>
            <div>
              <p><span>A</span>{a}</p>
              <h3><span>B</span>{b}<Check size={18} strokeWidth={2.5} aria-label="采用" /></h3>
            </div>
            <p>{why}</p>
          </div>
        ))}
      </div>
      <div className="usb-scope">
        <header><Monitor size={26} strokeWidth={1.5} aria-hidden /><h3>交付到哪一步了？</h3></header>
        <div>
          <p><b>Windows</b>首期已在 Windows 电脑上实测，完成核心工具链的封装与发布。5 分钟是起步体验的设计目标，实际用时会随电脑配置和已有环境变化。</p>
          <p><b>macOS</b>已完成跨平台兼容性与权限模型审计。安装方式、签名和授权都需要单独适配，目前还没有全面铺开。</p>
        </div>
        <p><ArrowRight size={18} aria-hidden /><b>下一步</b>在不同硬件配置的电脑上验证首次安装，再把更新机制做稳。尤其要确认，工具升级以后，用户还能顺利打开昨天做的东西。</p>
      </div>
      <div className="usb-colophon"><span>葛仁佑 / 柚子</span><i /><span className="usb-mono">AI USB · 04 / 04</span></div>
    </section>
  );
}

export default function AiUsbInstaller({ project, prev, next }: ExperienceProps) {
  return (
    <article
      data-project-slug={project.slug}
      data-bg={getThemePreset(project.theme).bg}
      data-accent={project.accentColor}
      className="relative z-10 min-h-screen overflow-x-clip pt-24 sm:pt-28 usb-site"
    >
      <div className="usb-manual">
        <ChapterNav />
        <Demo />
        <Observations />
        <Blueprint />
        <Decisions />
      </div>
      <ExperienceFooterNav project={project} prev={prev} next={next} />
    </article>
  );
}
