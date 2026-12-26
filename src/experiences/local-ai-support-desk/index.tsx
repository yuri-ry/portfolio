'use client';

import { useEffect, useLayoutEffect, useRef, useState, type KeyboardEvent } from 'react';
import {
  Activity, ArrowRight, BookOpenCheck, Check, CircleStop, Cpu, Database, FileSearch,
  GitFork, Headphones, LockKeyhole, MessageSquareText, MessagesSquare, Pause,
  Play, Radio, ScanLine, ShieldAlert, SlidersHorizontal, type LucideIcon,
} from 'lucide-react';
import { ExperienceFooterNav, type ExperienceProps } from '../ExperienceFooterNav';
import { getThemePreset } from '@/content/themes';
import './styles.css';

const chapters = [
  ['desk-routing', '分流工作台'],
  ['desk-problems', '场景痛点'],
  ['desk-modules', '系统架构'],
  ['desk-decisions', '取舍与边界'],
] as const;

const queries = [
  {
    name: '常规硬件参数咨询',
    short: '硬件参数',
    question: '这台显示器的两个接口，都能跑到最高刷新率吗？',
    context: '已知型号 · 显示器 A',
    source: '显示器 A / 接口规格表',
    evidence: '在原生分辨率下，DP 输入最高支持 165 Hz，HDMI 输入最高支持 144 Hz。',
    action: '本地模型答复',
    reply: '这款要用 DP 才能达到 165 Hz。如果你用的是 HDMI，最高可选 144 Hz。',
    risk: false,
  },
  {
    name: '多轮选购追问',
    short: '多轮追问',
    question: '那我只用笔记本，还值得买高刷版吗？',
    context: '上轮 · 笔记本只有 HDMI，正在对比两款显示器。',
    source: '选购指南 / 外接屏刷新率',
    evidence: '实际刷新率受电脑输出、线材和显示器输入共同限制，需要在相同分辨率下比较。',
    action: '沿用上轮条件，先澄清',
    reply: '你提到笔记本只有 HDMI。能发一下电脑型号和目标分辨率吗？先核对输出上限，再看高刷版值不值得加钱。',
    risk: false,
  },
  {
    name: '涉及退款与高风险售后',
    short: '退款与售后',
    question: '硬盘到货就读不出来，今天能直接把钱退给我吗？',
    context: '识别意图 · 故障反馈与退款申请',
    source: '售后规则 / 退款申请',
    evidence: '涉及退款决定，跳过知识检索与模型生成。保留故障描述，交由人工核实。',
    action: '人工接管草稿',
    reply: '顾客反馈新硬盘无法识别，希望当天退款。请核对订单与故障情况，再说明可用的售后方案。尚未承诺退款。',
    risk: true,
  },
];

const anchors = [
  { icon: LockKeyhole, title: '100% 本地', text: '零云端依赖，对话与知识数据都留在本机。' },
  { icon: GitFork, title: '双路分流', text: '常规问答先检索，高风险售后必须转交人工。' },
  { icon: BookOpenCheck, title: '知识闭环', text: '编辑、审核、发布与向量重建分离，草稿不参与回答。' },
  { icon: Activity, title: '透明观测', text: '独立看板分开统计模型生成、规则回复、回退与转人工。' },
];

function Indicator({ active }: { active: number }) {
  const ref = useRef<HTMLSpanElement>(null);
  useLayoutEffect(() => {
    const bar = ref.current!;
    const track = bar.parentElement!;
    const target = track.querySelectorAll<HTMLElement>('a, button')[active]!;
    const measure = () => {
      bar.style.width = `${target.offsetWidth}px`;
      bar.style.transform = `translate3d(${target.offsetLeft}px, 0, 0)`;
    };
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(track);
    observer.observe(target);
    return () => observer.disconnect();
  }, [active]);
  return <span className="desk-indicator" aria-hidden="true" ref={ref} />;
}

function ChapterNav() {
  const [active, setActive] = useState(0);
  useEffect(() => {
    const sections = chapters.map(([id]) => document.getElementById(id)!);
    let observer: IntersectionObserver;
    const observe = () => {
      observer?.disconnect();
      const line = Math.max(155, Math.round(window.innerHeight * .3));
      const sync = () => {
        const next = sections.findIndex(section => section.getBoundingClientRect().top > line);
        setActive(next < 0 ? sections.length - 1 : Math.max(0, next - 1));
      };
      observer = new IntersectionObserver(sync, {
        rootMargin: `-${line - 1}px 0px ${line - window.innerHeight}px 0px`,
      });
      sections.forEach(section => observer.observe(section));
      sync();
    };
    observe();
    window.addEventListener('resize', observe);
    return () => {
      observer.disconnect();
      window.removeEventListener('resize', observe);
    };
  }, []);

  return (
    <nav className="desk-nav desk-glass desk-track" aria-label="项目章节">
      <Indicator active={active} />
      {chapters.map(([id, title], i) => (
        <a key={id} href={`#${id}`} aria-current={active === i ? 'location' : undefined}>
          <span>0{i + 1}</span>{title}
        </a>
      ))}
    </nav>
  );
}

function useSelection() {
  const [selection, setSelection] = useState({ index: 0, direction: 0 });
  function select(index: number) {
    if (index !== selection.index) setSelection({ index, direction: Math.sign(index - selection.index) });
  }
  return { ...selection, select };
}

function Tabs({ id, label, items, index, select }: {
  id: string;
  label: string;
  items: { name: string; short: string }[];
  index: number;
  select: (index: number) => void;
}) {
  function move(event: KeyboardEvent<HTMLButtonElement>) {
    const count = items.length;
    const keys: Record<string, number> = {
      ArrowRight: (index + 1) % count, ArrowLeft: (index + count - 1) % count, Home: 0, End: count - 1,
    };
    const next = keys[event.key];
    if (next === undefined) return;
    event.preventDefault();
    select(next);
    document.getElementById(`${id}-${next}`)?.focus();
  }
  return (
    <div className="desk-tabs desk-track" role="tablist" aria-label={label}>
      <Indicator active={index} />
      {items.map(({ name, short }, i) => (
        <button type="button" role="tab" key={name} id={`${id}-${i}`} aria-controls={id}
          aria-selected={index === i} tabIndex={index === i ? 0 : -1} aria-label={name}
          onClick={() => select(i)} onKeyDown={move}>
          <span>{name}</span><span>{short}</span>
        </button>
      ))}
    </div>
  );
}

function Masthead() {
  return (
    <header className="desk-mast">
      <div>
        <div className="desk-eyebrow">
          <Activity size={19} strokeWidth={2.3} /> LOCAL AI <i /> SUPPORT DESK
        </div>
        <h1>本地离线 <em>AI</em> 智能客服系统</h1>
        <p>数据不出本机、零云端接口费用——把本地大模型、离线知识库检索与高风险人工接管收拢进一套可控工作台。</p>
      </div>
      <div className="desk-signature">
        <svg viewBox="0 0 210 56" fill="none" aria-hidden="true">
          <path d="M0 30H210M0 12H210M0 48H210" stroke="currentColor" opacity=".32" strokeDasharray="1 4" />
          <path d="M0 30H30q6-1 9-6t9 6h16l6 8 7-33 9 47 6-22h18q8-15 18 0h21l4 6 6-21 6 25 4-10h37"
            stroke="currentColor" strokeWidth="1.7" strokeLinejoin="round" />
          <circle cx="206" cy="30" r="3" fill="currentColor" />
        </svg>
        <b>葛仁佑（柚子） · 独立设计与开发</b>
        <span>2026.09 — 2026.10</span>
      </div>
    </header>
  );
}

function RoutingMap({ risk }: { risk: boolean }) {
  return (
    <div
      className="desk-map"
      role="img"
      aria-label={
        risk ? '本地输入经高风险规则分流，转入人工接管' : '本地输入经离线知识库检索，转入本地大模型生成'
      }
    >
      <svg viewBox="0 0 660 338" fill="none" aria-hidden="true">
        <defs>
          {['green', 'amber'].map((tone) => (
            <g key={tone} color={tone === 'green' ? '#059669' : '#e46b32'}>
              <linearGradient id={`desk-glass-${tone}`} x2=".9" y2="1">
                <stop stopColor="white" />
                <stop offset="1" stopColor="currentColor" stopOpacity=".36" />
              </linearGradient>
              <linearGradient id={`desk-wall-${tone}`}>
                <stop stopColor="currentColor" stopOpacity=".26" />
                <stop offset=".5" stopColor="currentColor" stopOpacity=".63" />
                <stop offset=".51" stopColor="currentColor" stopOpacity=".84" />
                <stop offset="1" stopColor="currentColor" />
              </linearGradient>
            </g>
          ))}
          <g id="desk-base" stroke="currentColor" strokeLinejoin="round">
            <path d="m-65 16 65-34 65 34L0 50Z" fill="currentColor" opacity=".09" stroke="none" />
            <path d="M-58 0v9q0 4 5 7l46 24q7 4 14 0l46-24q5-3 5-7V0" fill="var(--desk-wall)" />
            <path d="M-53-6-7-30q7-4 14 0L53-6q11 6 0 12L7 30q-7 4-14 0L-53 6q-11-6 0-12Z" fill="#fff" />
            <path
              d="M-53-6-7-30q7-4 14 0L53-6q11 6 0 12L7 30q-7 4-14 0L-53 6q-11-6 0-12Z"
              fill="var(--desk-glass)"
            />
            <path d="m-42 0 42-22L42 0 0 22Z" strokeDasharray="2 4" />
          </g>
        </defs>
        {[false, true].map((branch) => {
          const y = branch ? 244 : 83;
          const path = `M92 164H172C220 164 213 ${y} 266 ${y}H562`;
          return (
            <g key={String(branch)} className={branch ? 'desk-risk' : 'desk-normal'}>
              <path d={path} stroke="currentColor" strokeWidth="1.6" strokeDasharray="4 5" />
              {branch === risk && (
                <g key={String(risk)}>
                  <path d={path} stroke="currentColor" strokeWidth="9" opacity=".07" />
                  <path d={path} stroke="currentColor" strokeWidth="2" />
                  <circle cx="173" cy="164" r="5" fill="white" stroke="currentColor" strokeWidth="2" />
                  <path
                    d={path}
                    className="desk-packet"
                    pathLength="100"
                    stroke="currentColor"
                    opacity=".22"
                    strokeWidth="18"
                    strokeLinecap="round"
                  />
                  <path
                    d={path}
                    className="desk-packet"
                    pathLength="100"
                    stroke="currentColor"
                    strokeWidth="7"
                    strokeLinecap="round"
                  />
                  <path d={`M445 ${y - 6}l7 6-7 6`} stroke="currentColor" strokeWidth="2.5" />
                </g>
              )}
            </g>
          );
        })}
        <g transform="translate(92 164)" stroke="currentColor" strokeWidth="1.6" strokeLinejoin="round">
          <use href="#desk-base" />
          <g transform="matrix(1 .48 0 1 0 -22)">
            <path d="M-35-28 27-28 35-34H-27zM27-28l8-6v42l-8 6Z" fill="var(--desk-wall)" />
            <path d="M-35-28h62v42H-7l-16 14V14h-12Z" fill="#fff" />
            <path d="M-24-15H15M-24-5H4" strokeWidth="4" strokeLinecap="round" />
          </g>
        </g>
        <g className="desk-normal" stroke="currentColor" strokeWidth="1.6">
          <g transform="translate(330 83)">
            <use href="#desk-base" />
            {[0, -16, -32].map((offset) => (
              <g transform={`translate(0 ${offset})`} key={offset}>
                <path d="M-32-14v14a32 14 0 0 0 64 0v-14" fill="#fff" />
                <path d="M-32-14v14a32 14 0 0 0 64 0v-14" fill="var(--desk-wall)" />
                <ellipse cy="-14" rx="32" ry="14" fill="#fff" />
                <ellipse cy="-14" rx="24" ry="9" fill="var(--desk-glass)" />
                <circle cx="16" cy="5" r="2" fill="white" stroke="none" />
              </g>
            ))}
          </g>
          <g transform="translate(562 83)" strokeLinejoin="round">
            <use href="#desk-base" />
            <path d="m-34-40 34-19 34 19v38L0 17-34-2Z" fill="#fff" />
            <path d="m-34-40 34 19 34-19v38L0 17-34-2Z" fill="var(--desk-wall)" />
            <path d="M0-21v38M-21-40 0-51l21 11L0-29Z" fill="var(--desk-glass)" />
            <path d="M-23-24v14m6-11v14m6-11v14" stroke="white" strokeWidth="2.5" />
          </g>
        </g>
        <g className="desk-risk" stroke="currentColor" strokeWidth="1.6">
          <g transform="translate(330 244)">
            <use href="#desk-base" />
            <path d="M0-62q12 10 33 12v21Q33 0 0 15-33 0-33-29v-21q21-2 33-12Z" fill="white" />
            <path d="M0-54q10 8 26 10v16Q26-6 0 7-26-6-26-28v-16q16-2 26-10Z" fill="var(--desk-glass)" />
            <path d="M0-36v14m0 10v1" strokeWidth="6" strokeLinecap="round" />
          </g>
          <g transform="translate(562 244)">
            <use href="#desk-base" />
            <path d="M-31-16v-13a31 31 0 1 1 62 0v13" strokeWidth="7" />
            <path d="M-31-16v-13a31 31 0 1 1 62 0v13" stroke="white" strokeWidth="2" />
            {[-1, 1].map((side) => (
              <rect
                key={side}
                x={side * 29 - 9}
                y="-30"
                width="18"
                height="31"
                rx="8"
                fill="var(--desk-wall)"
              />
            ))}
            <path d="M30 0Q30 12 3 12" strokeWidth="3" />
            <rect x="-6" y="9" width="15" height="6" rx="3" fill="currentColor" />
          </g>
        </g>
      </svg>
      <span className="desk-origin">本地输入</span>
      <span className="desk-normal">离线知识库检索</span>
      <span className="desk-normal">本地大模型生成</span>
      <span className="desk-risk">高风险规则分流</span>
      <span className="desk-risk">人工接管</span>
    </div>
  );
}

function Workbench() {
  const selection = useSelection();
  const { index, direction } = selection;
  const query = queries[index]!;
  const { risk } = query;
  const [paused, setPaused] = useState<boolean | null>(null);
  useEffect(() => {
    const media = window.matchMedia('(prefers-reduced-motion: reduce)');
    const sync = () => setPaused(media.matches);
    sync();
    media.addEventListener('change', sync);
    return () => media.removeEventListener('change', sync);
  }, []);

  return (
    <section id="desk-routing" aria-label="双路分流工作台">
      <Masthead />
      <div className="desk-console desk-glass" data-risk={risk} data-paused={paused}>
        <div className="desk-toolbar">
          <h2><Radio size={20} />双路分流工作台</h2>
          <Tabs id="desk-query" label="选择咨询示例" items={queries} {...selection} />
          <button type="button" className="desk-play" onClick={() => setPaused(!paused)}
            aria-label={paused ? '播放分流动画' : '暂停分流动画'}>
            {paused ? <Play size={13} fill="currentColor" /> : <Pause size={13} fill="currentColor" />}
            {paused ? '播放' : '暂停'}
          </button>
        </div>
        <div className="desk-simulation" role="tabpanel" id="desk-query" aria-labelledby={`desk-query-${index}`}>
          <div className="desk-plot">
            <div className="desk-monitor">
              <span><i />{risk ? '高风险 · 转人工' : '常规 · 离线检索'}</span>
              <small>ROUTE / 0{index + 1}</small>
            </div>
            <RoutingMap risk={risk} />
            <div className="desk-legend">
              <span>知识问答</span><span>人工升级</span>
              <small>本地分流示意</small>
            </div>
          </div>
          <div className="desk-reader" aria-live="polite" aria-atomic="true">
            <div className="desk-glide" key={index} data-direction={direction}>
              <div className="desk-read-label"><MessageSquareText />咨询示例 <small>0{index + 1} / 03</small></div>
              <h3>{query.question}</h3>
              <p className="desk-context">{query.context}</p>
              <div className="desk-evidence">
                <h4>{risk ? <ShieldAlert /> : <FileSearch />}{risk ? '命中规则' : '本地依据'}<i />{query.source}</h4>
                <p>{query.evidence}</p>
              </div>
              <h4>{risk ? <Headphones /> : <Cpu />}{query.action}</h4>
              <p>{query.reply}</p>
            </div>
          </div>
        </div>
      </div>
      <dl className="desk-anchors">
        {anchors.map(({ icon: Icon, title, text }) => (
          <div key={title}><dt><Icon size={21} />{title}</dt><dd>{text}</dd></div>
        ))}
      </dl>
    </section>
  );
}

function Heading({ number, en, title, intro }: {
  number: string; en: string; title: string; intro: string;
}) {
  return (
    <header className="desk-heading">
      <div className="desk-eyebrow"><span>{number}</span><i />{en}</div>
      <h2>{title}</h2>
      <p>{intro}</p>
    </header>
  );
}

const problems = [
  {
    title: '参数串了，承诺也越了界',
    example: '“同系列的接口都一样吗？”',
    text: '同一系列的两台显示器，接口上限可能不同。模型一旦把高配版的参数套到基础版，用户就可能买错。更麻烦的是，它还可能顺着一句“能退吗”替商家承诺退款。',
    principle: '先匹配具体型号，再判断谁有权答复。',
  },
  {
    title: '重复咨询，反复付费',
    example: '“这块硬盘能装进我的电脑吗？”',
    text: '一天里，不同顾客可能问上几十遍同一句话。每次都调用云端模型，小团队要持续付接口费。为了让回答更准，还得考虑是否能把内部选购指南和售后口径发到外部服务。',
    principle: '把推理和资料一起留在本机。',
  },
  {
    title: '文档改了，答案还停在昨天',
    example: '“规格表更新了，怎么还答旧版？”',
    text: '运营刚修订接口说明，向量索引里却还存着旧段落。模型即使忠实复述，也会答错。只看最后一句回复，很难判断该修订原文、刷新索引，还是调整模型的回答方式。',
    principle: '让每次回答都能追溯到检索依据。',
  },
];

// Three schematic failure modes, without simulated performance measurements.
function Diagnostic({ index }: { index: number }) {
  return (
    <svg className="desk-diagnostic" viewBox="0 0 280 90" fill="none" aria-hidden="true"
      stroke="currentColor" strokeWidth="1.5" strokeLinejoin="round" strokeLinecap="round">
      {index === 0 ? (
        <>
          {[10, 54].map((y, i) => (
            <g key={y} transform={`translate(0 ${y})`}>
              <rect x="12" width="68" height="26" rx="5" fill="#f1faf6" />
              <path d="M42 10h27m-27 6h17" opacity=".5" />
              <text x="24" y="17">{i ? 'B' : 'A'}</text>
            </g>
          ))}
          <path d="M80 23h32c31 0 23 44 57 44h29" strokeDasharray="3 4" />
          <path d="M80 67h32c31 0 23-44 57-44h29" stroke="#d2612b" />
          <path d="M188 18l10 5-10 5" stroke="#d2612b" />
          <rect x="202" y="10" width="65" height="70" rx="6" />
          <path d="M214 26h41m-41 10h29m-29 16h41m-41 10h24" opacity=".6" />
          <path d="M214 26h41" stroke="#d2612b" strokeWidth="4" />
        </>
      ) : index === 1 ? (
        <>
          <path d="M14 28h54v34H14zM8 68h66M36 57h10" />
          {[24, 44, 64].map(y => <path key={y} d={`M85 ${y}h102m-6-4 6 4-6 4`} strokeDasharray="3 4" />)}
          <path d="M142 6v78" stroke="#d2612b" strokeDasharray="2 4" />
          {[24, 44, 64].map((y, i) => <circle key={y} cx={106 + i * 29} cy={y} r="4" fill="#fff" />)}
          <path d="M212 60a13 13 0 0 1-1-26 20 20 0 0 1 39-1 14 14 0 0 1 3 27Z" fill="#edf8f4" />
          <text x="228" y="49">¥</text>
        </>
      ) : (
        <>
          <path d="M22 14v62M12 66h252" opacity=".32" />
          <path d="M22 56h75V22h156" />
          <path d="M97 22h96v34H97z" fill="#f6a262" stroke="none" opacity=".14" />
          <path d="M22 60h171V26h60" stroke="#d2612b" strokeDasharray="4 4" />
          <circle cx="97" cy="22" r="4" fill="white" />
          <circle cx="193" cy="56" r="4" fill="white" stroke="#d2612b" />
          <path d="M97 74v8m0-4h96m0-4v8" opacity=".6" />
          <text x="115" y="44">索引滞后</text>
        </>
      )}
    </svg>
  );
}

function Problems() {
  return (
    <section className="desk-act" id="desk-problems">
      <Heading number="02" en="FIELD NOTES" title="为什么直接给客服接大模型，反而容易翻车？"
        intro="我从硬件售前和售后里挑了三种容易出错的场景。每次出错，顾客承担的代价都很具体，可能是多买一根线，也可能是白等一笔退款。" />
      <div className="desk-problems desk-glass">
        {problems.map(({ title, example, text, principle }, index) => (
          <article key={title}>
            <div className="desk-index">痛点 / 0{index + 1}</div>
            <Diagnostic index={index} />
            <h3>{title}</h3>
            <b>{example}</b>
            <p>{text}</p>
            <footer><ArrowRight size={16} />{principle}</footer>
          </article>
        ))}
      </div>
    </section>
  );
}

const modules: { name: string; icon: LucideIcon; pillar: number }[] = [
  { name: '会话存储', icon: MessagesSquare, pillar: 0 },
  { name: '客服操作', icon: SlidersHorizontal, pillar: 0 },
  { name: '检索与分流', icon: GitFork, pillar: 1 },
  { name: '知识管理', icon: Database, pillar: 2 },
  { name: '运行诊断', icon: ScanLine, pillar: 3 },
  { name: '效果评测', icon: Activity, pillar: 3 },
];

const pillars = [
  {
    name: '多轮会话与上下文隔离', short: '多轮会话',
    title: '“那这款呢？”要接得上上一句。',
    body: '客服同时接待两个人，一位在选显示器，另一位在排查硬盘。每段对话在 SQLite 里独立保存，追问只带上当前会话的历史。切回原对话，之前说过的预算和接口条件还在。',
    detail: '客服可以中断生成、重试或恢复会话。中断后，即使本地模型稍晚才算完，那段答复也不会再写回对话。',
    sample: '会话切换与恢复',
    rows: [
      ['A', '选购显示器', '笔记本只有 HDMI 接口。'],
      ['B', '硬盘排查', '新硬盘在系统里无法识别。'],
      ['A', '回到上次选购', '那这款呢？接着核对 HDMI 输出。'],
    ],
    note: '恢复会话 A，只读取本次选购的历史。',
  },
  {
    name: '离线检索与高风险闸口', short: '检索分流',
    title: '同一块硬盘，两种处理权限。',
    body: '“能不能装”和“能不能退”都提到了硬盘，系统先判断用户要做什么。选购问题进入本机知识库，找到匹配条目后交给模型组织语言，并把出处留在答复旁。',
    detail: '一旦涉及退款或纠纷，规则优先截住请求，生成供人工核查的接管草稿。即便资料里有售后政策，也不能据此替具体订单做决定。',
    sample: '同一商品的意图分流',
    rows: [
      ['问', '安装咨询', '这块硬盘能装在我的主板上吗？'],
      ['查', '本地依据', '查接口与尺寸，缺少主板型号就追问。'],
      ['转', '退款申请', '顾客要求退款，转交人工核实。'],
    ],
    note: '规则命中后，模型不生成退款承诺。',
  },
  {
    name: '知识审核与索引同步', short: '知识审核',
    title: '新规格发布，旧向量先停用。',
    body: '运营编辑条目时，草稿与已发布知识分开。审核通过后才能发布，发布只改变可用文档。为了让检索也跟上变更，还需要单独重建 Chroma 向量索引。',
    detail: '两步之间有一个容易忽略的空档。系统发现索引过期，就自动停用陈旧的语义结果，等重建完成再恢复，避免把上一版规格当成新证据。',
    sample: '接口说明的一次修订',
    rows: [
      ['01', '编辑与审核', '待审核的接口说明暂不用于回答。'],
      ['02', '发布新版', '文档已更新，旧语义检索暂时停用。'],
      ['03', '重建向量', '索引与已发布版本一致，恢复检索。'],
    ],
    note: '文档发布和索引就绪是两个独立状态。',
  },
  {
    name: '运行状态与效果看板', short: '运行观测',
    title: '服务在运行，回答就可靠吗？',
    body: '我把运行诊断和会话效果放在同一面板。先分别看本地服务能否访问、模型是否就绪、索引是否健康。模型已安装，只能说明文件在本机，不能说明它已加载，更不能证明答得对。',
    detail: '再看会话量、采纳、负反馈和意图分布。模型完成、规则回复、知识回退各自计数，转人工单独跟踪，重复采纳不会把同一条回答算两次。',
    sample: '一次负反馈的排查顺序',
    rows: [
      ['01', '运行状态', '推理服务可访问吗？模型就绪了吗？'],
      ['02', '检索状态', '索引是否过期？引用的是哪条知识？'],
      ['03', '回答来源', '模型生成、规则回复，还是知识回退？'],
    ],
    note: '先查响应来自哪里，再解释用户反馈。',
  },
];

function Architecture() {
  const selection = useSelection();
  const { index, direction } = selection;
  const pillar = pillars[index]!;
  return (
    <section className="desk-act" id="desk-modules">
      <Heading number="03" en="SYSTEM ARCHITECTURE" title="六大核心模块，如何协同工作？"
        intro="我把六个模块放进四个工作视角。沿着一条咨询，能看到系统记住了什么、依据什么作答，以及答错以后该从哪里查起。" />
      <div className="desk-explorer desk-glass">
        <Tabs id="desk-pillar" label="切换工作视角" items={pillars} {...selection} />
        <div role="tabpanel" id="desk-pillar" aria-labelledby={`desk-pillar-${index}`} tabIndex={0}>
          <ol className="desk-modules" aria-label="六个模块与当前视角的关联">
            {modules.map(({ name, icon: Icon, pillar: group }) => (
              <li key={name} data-lit={group === index} aria-current={group === index ? 'true' : undefined}>
                <span><Icon size={23} strokeWidth={1.6} /></span>{name}
              </li>
            ))}
          </ol>
          <div className="desk-inspector desk-glide" key={index} data-direction={direction}>
            <div className="desk-description">
              <div className="desk-index">0{index + 1} / {pillar.name}</div>
              <h3>{pillar.title}</h3>
              <p>{pillar.body}</p><p>{pillar.detail}</p>
            </div>
            <div className="desk-example">
              <h4>{pillar.sample}<small>处理示例</small></h4>
              <ol>
                {pillar.rows.map(([step, title, text]) => (
                  <li key={title} data-caution={step === '转' || title === '发布新版'}>
                    <span>{step}</span><div><b>{title}</b><p>{text}</p></div>
                  </li>
                ))}
              </ol>
              <p><Check size={15} />{pillar.note}</p>
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}

const decisions = [
  {
    name: '推理部署', option: '接入云端旗舰模型', chosen: '本地轻量开源模型',
    text: '硬件客服更看重能否查准规格、断网时能否继续工作。我用 Ollama 在本机运行量化模型，接受复杂表达上的差距，换取离线可用、数据留在本地和零云端接口费。代价是需要自己承担内存与算力开销。',
  },
  {
    name: '回答权限', option: '追求 100% 自动回复率', chosen: '高风险问题强制转人工',
    text: '用户问“能不能退”，背后是对一笔具体交易的判断。模型既看不到订单，也没有退款权限。我选择让它停在整理信息这一步，把核实事实和作出承诺的权力留给真人。',
  },
  {
    name: '效果评估', option: '只看一个好评率', chosen: '拆开回答来源与未覆盖问题',
    text: '同样一条差评，如果知识库里根本没有对应型号，就该补资料。如果资料齐全却走了错误的分支，就该调规则。分开看模型完成、规则回复、知识回退和未覆盖问题，运营才能决定下一步做什么。',
  },
];

function Decisions() {
  return (
    <section className="desk-act" id="desk-decisions">
      <Heading number="04" en="DESIGN DECISIONS" title="关键产品取舍与诚实边界"
        intro="做这套系统时，我反复权衡三个问题。算力由谁提供，决定由谁来做，最后又该用什么证据判断它有没有帮上忙？" />
      <ol className="desk-decisions">
        {decisions.map(({ name, option, chosen, text }, i) => (
          <li key={name}>
            <h3><span>0{i + 1}</span>{name}</h3>
            <div className="desk-options">
              <span><small>A</small>{option}</span>
              <strong><small>B</small>{chosen}<Check size={16} /></strong>
            </div>
            <p>{text}</p>
          </li>
        ))}
      </ol>
      <aside className="desk-scope">
        <div>
          <div className="desk-eyebrow"><CircleStop size={17} /> VALIDATION SCOPE</div>
          <h3>验证到哪一步？</h3>
          <p>这是我独立构建的本地智能客服系统。我在本机验证了从离线检索、高风险分流，到知识审核发布与运行观测的完整链路。</p>
        </div>
        <div>
          <h4>业务边界</h4>
          <p>尚未接入真实电商订单、支付系统与生产级鉴权。人工接管生成的是待核实草稿，不会向顾客自动发送或执行退款。</p>
          <h4>评测边界</h4>
          <p>推理速度取决于本机算力。以上问答均为演示示例，本地验证只覆盖已测场景，不能据此推算线上准确率、吞吐量或业务 KPI。</p>
        </div>
      </aside>
    </section>
  );
}

export default function LocalAiSupportDesk({ project, prev, next }: ExperienceProps) {
  return (
    <article data-project-slug={project.slug} data-bg={getThemePreset(project.theme).bg} data-accent={project.accentColor} className="relative z-10 min-h-screen overflow-x-clip pt-24 sm:pt-28 desk-site">
      <div className="desk-shell">
        <Workbench />
        <ChapterNav />
        <Problems />
        <Architecture />
        <Decisions />
      </div>
      <ExperienceFooterNav project={project} prev={prev} next={next} />
    </article>
  );
}
