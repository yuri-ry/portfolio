'use client';

import { useEffect, useLayoutEffect, useRef, useState, type ReactNode } from 'react';
import {
  Archive, ArrowDownRight, ArrowRight, BookOpen, Check, CircleHelp, FileText,
  FolderOpen, History, Inbox, Layers3, Leaf, Link2, LockKeyhole, MessageCircle,
  Minus, NotebookPen, Pause, Play, Search, ShieldCheck, Sprout, TextQuote,
} from 'lucide-react';
import { getThemePreset } from '@/content/themes';
import { ExperienceFooterNav, type ExperienceProps } from '../ExperienceFooterNav';
import './styles.css';

const chapters = [
  ['pc-start', '上下文装配台', '装配台'],
  ['pc-friction', '协作痛点', '痛点'],
  ['pc-structure', '架构与召回', '架构'],
  ['pc-choices', '取舍与边界', '取舍'],
] as const;

function useSelection(initial = 0) {
  const [selection, setSelection] = useState({ index: initial, direction: 1 });
  return {
    ...selection,
    select: (index: number) => setSelection(last => index === last.index ? last : {
      index, direction: index > last.index ? 1 : -1,
    }),
  };
}

type Selection = ReturnType<typeof useSelection>;

function Glide({ state, children }: { state: Selection; children: ReactNode }) {
  return <div key={state.index} className="pc-glide" data-direction={state.direction}>{children}</div>;
}

// The same ruler follows links, compact buttons and multi-line cards.
function Track({ active, children }: { active: number; children: ReactNode }) {
  const track = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    const root = track.current!;
    const indicator = root.querySelector<HTMLElement>('.pc-indicator')!;
    const items = root.querySelectorAll<HTMLElement>(':scope > a, :scope > button');
    const measure = () => {
      const item = items[active];
      if (!item) return;
      indicator.style.width = item.offsetWidth + 'px';
      indicator.style.height = item.offsetHeight + 'px';
      indicator.style.transform = `translate3d(${item.offsetLeft}px, ${item.offsetTop}px, 0)`;
      indicator.style.opacity = '1';
    };
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(root);
    items.forEach(item => observer.observe(item));
    return () => observer.disconnect();
  }, [active]);
  return (
    <div ref={track} className="pc-track">
      <span className="pc-indicator" aria-hidden />
      {children}
    </div>
  );
}

function Switches({ state, label, items }: { state: Selection; label: string; items: ReactNode[] }) {
  return (
    <div role="group" aria-label={label} className="pc-switch">
      <Track active={state.index}>
        {items.map((item, i) => (
          <button type="button" key={i} aria-pressed={i === state.index} onClick={() => state.select(i)}>
            {item}
          </button>
        ))}
      </Track>
    </div>
  );
}

function Chapters() {
  const [active, setActive] = useState(0);
  useEffect(() => {
    const sections = chapters.map(([id]) => document.getElementById(id)!);
    let observer: IntersectionObserver;
    const watch = () => {
      observer?.disconnect();
      const line = Math.max(160, Math.round(innerHeight * .28));
      const update = () => {
        const passed = sections.filter(section => section.getBoundingClientRect().top <= line);
        setActive(Math.max(0, passed.length - 1));
      };
      observer = new IntersectionObserver(update, {
        rootMargin: `-${line - 1}px 0px ${line - innerHeight}px 0px`,
      });
      sections.forEach(section => observer.observe(section));
      update();
    };
    watch();
    window.addEventListener('resize', watch);
    return () => {
      window.removeEventListener('resize', watch);
      observer.disconnect();
    };
  }, []);
  return (
    <nav className="pc-nav pc-paper" aria-label="项目章节">
      <span className="pc-mono"><BookOpen size={16} /> 章节索引</span>
      <Track active={active}>
        {chapters.map(([id, label, short], i) => (
          <a key={id} href={'#' + id} aria-label={label} aria-current={active === i ? 'location' : undefined}>
            <span>0{i + 1}</span><b>{label}</b><b>{short}</b>
          </a>
        ))}
      </Track>
    </nav>
  );
}

// A botanical plate printed directly on the page. Each leaf shares the same engraved veins.
function YuzuPlate() {
  return (
    <svg className="pc-plate" viewBox="0 0 540 380" fill="none" aria-hidden="true">
      <defs>
        <linearGradient id="pc-blade" x1="0" x2=".7" y2=".8">
          <stop stopColor="#a4ad50"/><stop offset=".6" stopColor="#657c2e"/><stop offset="1" stopColor="#354e1f"/>
        </linearGradient>
        <radialGradient id="pc-rind" cx=".31" cy=".29" r=".77">
          <stop stopColor="#fff596"/><stop offset=".44" stopColor="#f7dc46"/>
          <stop offset=".79" stopColor="#e8b72b"/><stop offset="1" stopColor="#b39225"/>
        </radialGradient>
        <pattern id="pc-pores" width="16" height="13" patternUnits="userSpaceOnUse">
          <path d="M2 2h.4M7 8h.1M12 4h.1M15 10h.2M3 12h.1" stroke="#976b0c" strokeWidth="1.55" strokeLinecap="round" opacity=".38"/>
          <path d="M2 3h.7M11 5h.6M7 9h.4" stroke="#fffbd0" strokeWidth="1.15" strokeLinecap="round"/>
        </pattern>
        <pattern id="pc-etch" width="3" height="3" patternUnits="userSpaceOnUse" patternTransform="rotate(31)">
          <path d="M0 0V3" stroke="#293c10" strokeWidth=".85" opacity=".6"/>
        </pattern>
        <path id="pc-lamina" d="M0 0C35-44 81-50 129-20Q145-9 166-7C144 0 139 13 118 24C72 47 19 24 0 0Z"/>
        <g id="pc-sprig">
          <use href="#pc-lamina" fill="url(#pc-blade)" stroke="#465e24"/>
          <path d="M0 0Q65-12 166-7C144 0 139 13 118 24C72 47 19 24 0 0Z" fill="#1e3815" opacity=".35"/>
          <use href="#pc-lamina" fill="url(#pc-etch)"/>
          <g stroke="#ebe6a3" strokeLinecap="round">
            <path d="M-9 1Q70-11 161-7" strokeWidth="1.6"/>
            {[0, 1, 2, 3, 4, 5, 6, 7, 8].map(i => {
              const x = 10 + i * 14;
              const h = Math.round(9 + 18 * Math.sin((i + .4) * Math.PI / 9));
              return <path key={i} opacity=".58" strokeWidth=".85"
                d={`M${x} ${-1 - i * .8}q15 -3 27 -${h}M${x + 2} ${-1 - i * .8}q10 10 29 ${h * 1.25}`}/>;
            })}
          </g>
        </g>
        <path id="pc-fruit" d="M-4-76C12-80 26-85 42-74Q68-68 78-44Q96-23 89 5Q91 35 69 56Q56 75 32 78Q10 88-7 82Q-42 84-60 65Q-82 53-86 29Q-97 5-88-20Q-86-43-64-61Q-40-84-4-76Z"/>
        <g id="pc-yuzu">
          <use href="#pc-fruit" fill="url(#pc-rind)" stroke="#ae8e2f" strokeWidth="1.3"/>
          <use href="#pc-fruit" fill="url(#pc-pores)"/>
          <path d="M-86 29Q-37 96 36 57Q81 36 84-31Q110 24 66 58Q43 86-7 82Q-64 83-86 29" fill="url(#pc-etch)"/>
          <path d="M-27-68Q-10-63-4-74L8-87L7-76Q17-73 32-73L14-67L21-57L1-65L-14-56L-10-66Z" fill="#61732c" stroke="#4b6025"/>
        </g>
      </defs>
      <g stroke="#829059" strokeWidth=".85" opacity=".65">
        <circle cx="273" cy="190" r="160" strokeDasharray="2 5"/>
        <circle cx="273" cy="190" r="142" opacity=".4"/>
        <path d="M273 12v18m-8-9h16M443 190h18m-9-9v18M82 190h18m-9-9v18M273 350v15m-8-7h16"/>
        <path d="M325 270l49 48h125M64 79h75l38 38"/>
      </g>
      <g stroke="#685b32" strokeLinecap="round">
        <path d="M60 303Q136 241 195 154T367 93" strokeWidth="7"/>
        <path d="M145 219Q201 165 311 163L348 189M208 142Q230 107 224 57M259 163L241 199" strokeWidth="4"/>
        <path d="M60 301Q137 237 195 152T367 91" stroke="#b7a36a" strokeWidth="2"/>
      </g>
      <use href="#pc-sprig" transform="translate(166 195) rotate(206) scale(.91 .83)"/>
      <use href="#pc-sprig" transform="translate(144 220) rotate(152) scale(.78 .73)"/>
      <use href="#pc-sprig" transform="translate(207 143) rotate(242) scale(.85 .87)"/>
      <use href="#pc-sprig" transform="translate(229 118) rotate(-52) scale(.85 .75)"/>
      <use href="#pc-sprig" transform="translate(307 90) rotate(-12) scale(1.07 .88)"/>
      <use href="#pc-sprig" transform="translate(311 92) rotate(25) scale(1.13 1.05)"/>
      <use href="#pc-sprig" transform="translate(142 226) rotate(58) scale(.85 .8)"/>
      <use href="#pc-yuzu" transform="translate(372 224) rotate(-18) scale(.72)"/>
      <use href="#pc-yuzu" transform="translate(237 247) rotate(10)"/>
      <use href="#pc-sprig" transform="translate(208 153) rotate(-13) scale(.95 .76)"/>
      <g fill="#586c2e">
        <text x="64" y="70" fontFamily="var(--font-mono)" fontSize="11" letterSpacing="1.4">FIG. 01</text>
        <text x="376" y="307" fontFamily="Georgia, serif" fontStyle="italic" fontSize="19">Citrus junos</text>
        <circle cx="325" cy="270" r="3"/><circle cx="177" cy="117" r="3"/>
      </g>
    </svg>
  );
}

function Hero() {
  return (
    <header className="pc-hero">
      <div>
        <p className="pc-mono"><Sprout size={19}/> PERSONAL CONTEXT OS · 个人长期记忆底座</p>
        <h1>个人知识库<em>与上下文检索系统</em></h1>
        <p className="pc-lead">在多个 AI 窗口间切换，最耗神的是反复讲那段开场白。项目走到哪儿了，为什么推翻上一稿，我习惯怎样协作？</p>
        <p className="pc-lead">我把这些背景整理成能随身带走的记忆。新对话接得上进度，AI 找得准依据，也知道哪些事该停下来问我。</p>
        <p className="pc-byline">葛仁佑 <span>/</span> 柚子 <i/> 产品设计 · 信息架构 · AI 工作流</p>
      </div>
      <YuzuPlate />
    </header>
  );
}

const scenes = [
  {
    title: '开启新项目', icon: Sprout, prompt: '帮我策划一本城市散步手册。',
    tags: ['读者定位', '写作偏好'], context: '写给初次到访的人。用步行时间描述距离，少用旅游宣传语。',
    blank: '手册打算写给谁看？想先按热门景点分区，还是按游览天数来编排？',
    loaded: '从第一次到访的人下车那一刻写起。每段先说走多久，再给一个认路的地标。第一条路线从哪一站开始？',
    notes: ['新项目还没有进度记录，我得重新描述早已确认的读者和风格。', '沿用能跨项目复用的写作偏好，把具体路线留给这一次决定。'],
  },
  {
    title: '跨窗口续接', icon: History, prompt: '接着改昨天的展览海报。',
    tags: ['选稿记录', '待办事项'], context: '已确认蓝白版。保留主视觉，只补地点和开放时间。',
    blank: '把最终选中的版本再发一次吧。昨天谈到哪些地方要改？',
    loaded: '沿用蓝白版，标题和主视觉都保留。把地点和开放时间排在标题下方，等你确认这两项的具体内容。',
    notes: ['换到新窗口后，还得翻回昨天的对话，找出哪一稿通过了。', '交接只带走已定事项与下一步，淘汰稿的配色不再参与判断。'],
  },
  {
    title: '长期经验复用', icon: TextQuote, prompt: '帮我看一下这份访谈提纲。',
    tags: ['访谈复盘', '提问原则'], context: '先问一次真实经历，再追问原因。每次只问一件事。',
    blank: '可以从问题顺序、访谈时长和覆盖范围来检查。你最想先看哪一项？',
    loaded: '把「你喜欢这个功能吗，为什么」拆开。先问「你上次用它是什么时候」，听完经过，再问当时为什么选它。',
    notes: ['我知道上次访谈哪里没问好，新窗口却只能做常规检查。', '复用上次复盘提出的问法，受访者的身份和原话都留在原项目。'],
  },
  {
    title: '冲突事实核对', icon: CircleHelp, prompt: '把活动日期补进邀请函。',
    tags: ['通知草稿', '变更记录'], context: '初稿写周六，后续讨论提到周日。改期尚未确认。',
    blank: '可以，请告诉我活动日期，我会把它补在邀请函开头。',
    loaded: '初稿和后续讨论的日期不一致。周日是已确认的改期，还是备选？确认前我会在邀请函中保留「日期待定」。',
    notes: ['只给出任务，新窗口看不到两份材料之间的分歧。', '较新的说法也可能只是提议。把冲突摆出来，由人确认哪条生效。'],
  },
];

const anchors = [
  ['3 层', '分层知识结构', '原始来源 · 正式知识 · 协作规则'],
  ['4 步', '记忆生命周期', '自动捕获 · 定期整理 · 按需召回 · 项目复盘'],
  ['本地优先', 'Markdown + 双链', '文本随时可读、可迁移，换工具也能接着用。'],
  ['人工可控', '置信度与复核边界', '区分确认事实、有据推测和待确认项。'],
];

const layers = [
  {
    title: '原始档案层', icon: Archive, en: 'SOURCES', summary: '保留出处，只增不减',
    copy: '保存对话原文、原始材料与形成时间。补充说明另记一条，保留判断发生时的语境。如果两条结论打架，我能回去逐句核对，分辨当时说的是提议还是决定。',
    example: '初稿写着「周六举办」，讨论中有人提问「能否改到周日？」两份原文分别保留。',
  },
  {
    title: '正式知识层', icon: BookOpen, en: 'KNOWLEDGE', summary: '当前结论置顶，变更留痕',
    copy: '同一件事维护在同一页。页首写当前生效的结论、适用范围和依据，确认发生变化就在原处更新。页底保留变更轨迹，方便解释什么时候改了主意。',
    example: '页首写「活动日期待确认」。页底注明初稿日期和改期提议，分别链接到对应原文。',
  },
  {
    title: '规则与方法层', icon: NotebookPen, en: 'PRACTICE', summary: '按任务取用，限定适用范围',
    copy: '把多次复盘后仍然有用的判断写成简短的协作规则，注明在什么场景下使用。开始写稿时只读写作与核对方法，其他任务的操作细节不用挤进开场。',
    example: '发布邀请函前检查日期依据。如果只有讨论记录，没有最终确认，就把问题交还给负责人。',
  },
];

function PaperStack({ active }: { active?: number }) {
  return (
    <div className="pc-stack" aria-hidden>
      {layers.map(({ icon: Icon, title }, i) => (
        <div key={title} className="pc-sheet" data-lit={active == null || active === i}>
          <div>{active == null && i === 2 ? <Sprout/> : <Icon/>}</div>
          <span>0{i + 1}</span>
        </div>
      ))}
    </div>
  );
}

function Stream() {
  const [playing, setPlaying] = useState(false);
  const [reduced, setReduced] = useState(false);
  useEffect(() => {
    const media = matchMedia('(prefers-reduced-motion: reduce)');
    const sync = () => {
      setReduced(media.matches);
      setPlaying(!media.matches);
    };
    sync();
    media.addEventListener('change', sync);
    return () => media.removeEventListener('change', sync);
  }, []);
  return (
    <button type="button" className="pc-play" aria-pressed={playing} disabled={reduced}
      aria-label={reduced ? '已按系统偏好关闭动效' : playing ? '暂停上下文流动' : '播放上下文流动'}
      onClick={() => setPlaying(!playing)}>
      {playing ? <Pause size={13} fill="currentColor"/> : <Play size={13} fill="currentColor"/>}
      {reduced ? '静态' : playing ? '暂停' : '播放'}
    </button>
  );
}

function Workbench() {
  const scenario = useSelection();
  const comparison = useSelection(1);
  const scene = scenes[scenario.index]!;
  return (
    <section id="pc-start" className="pc-lab" aria-labelledby="pc-lab-title">
      <div className="pc-lab-bar">
        <h2 id="pc-lab-title"><Layers3 size={20}/> 上下文装配台</h2>
        <span className="pc-mono"><span>ACT 01　/　</span>场景示例　0{scenario.index + 1} / 04</span>
        <Stream/>
      </div>
      <div className="pc-bench pc-paper">
        <div className="pc-scenarios">
          <Switches state={scenario} label="选择协作场景" items={scenes.map(({ title, icon: Icon }) =>
            <><Icon size={16}/>{title}</>)}/>
        </div>
        <div className="pc-grid pc-flow" aria-live="polite">
          <div className="pc-wire" aria-hidden><i/><i/></div>
          <div className="pc-slip">
            <span><MessageCircle size={16}/> 对话输入</span>
            <Glide state={scenario}><p>“{scene.prompt}”</p></Glide>
          </div>
          <div className="pc-core">
            <PaperStack/>
            <Glide state={scenario}>
              <div className="pc-tags">{scene.tags.map(tag => <span key={tag}>{tag}</span>)}</div>
            </Glide>
          </div>
          <div className="pc-slip pc-result">
            <span><Link2 size={16}/> 本次挂载</span>
            <Glide state={scenario}><p>{scene.context}</p></Glide>
          </div>
        </div>
        <div className="pc-compare">
          <Switches state={comparison} label="选择回答查看差异" items={[
            <><span><MessageCircle size={17}/>空白对话</span><Glide state={scenario}><p>{scene.blank}</p></Glide></>,
            <><span><Sprout size={18}/>按需挂载上下文</span><Glide state={scenario}><p>{scene.loaded}</p></Glide></>,
          ]}/>
          <div className="pc-note" aria-live="polite">
            <ArrowDownRight size={16}/><Glide state={scenario}><Glide state={comparison}>{scene.notes[comparison.index]}</Glide></Glide>
          </div>
        </div>
      </div>
      <dl className="pc-anchors">
        {anchors.map(([term, label, detail]) => (
          <div key={term}><dt>{term}</dt><dd>{label}</dd><dd>{detail}</dd></div>
        ))}
      </dl>
    </section>
  );
}

function Heading({ number, en, children, intro }: { number: string; en: string; children: ReactNode; intro: string }) {
  return (
    <header className="pc-heading">
      <div className="pc-mono"><Leaf size={16}/> ACT {number} <i/> {en}</div>
      <h2>{children}</h2>
      <p>{intro}</p>
    </header>
  );
}

const frictions = [
  {
    title: '换个窗口，背景又得重讲',
    quote: '“昨天已经定过了，怎么又问一遍？”',
    copy: '一个窗口做选题，另一个窗口审稿。刚切过去，项目目标、踩过的坑和沟通偏好都要再讲一次。更难补齐的是当时为什么放弃某个方向。漏掉这句，新窗口就可能把旧方案又推荐一遍。',
    lesson: '交接时，留下决定和理由，写清下一步。',
    icon: History, labels: ['项目目标', '项目目标', '项目目标'],
  },
  {
    title: '措辞很像，结论却已过期',
    quote: '“两稿都写了日期，到底信哪一稿？”',
    copy: '把全部对话交给纯向量检索，语义相近的草稿、定稿和改期讨论都可能被找回来。检索能判断它们在谈同一件事，却无法仅凭相似度判断哪条获批、哪条已撤回。材料越齐，越容易串台。',
    lesson: '先查生效状态，有分歧再回看原文。',
    icon: Search, labels: ['初稿 · 周六', '提议 · 周日', '尚待确认'],
  },
  {
    title: '说过一次，就成了长期偏好',
    quote: '“我说这次简短点，怎么篇篇都删？”',
    copy: '赶时间时，我可能只想看一段摘要。自动记忆一旦把这句话写成「偏爱短文」，下次做深度分析就可能漏掉必要的论证。涉及个人信息时，未经确认的推断还可能被带到无关场合。',
    lesson: '先限定适用范围，敏感推断留给人复核。',
    icon: LockKeyhole, labels: ['本次任务', '长期偏好？', '仅限本次'],
  },
];

function Friction() {
  return (
    <section className="pc-act" id="pc-friction">
      <Heading number="02" en="FIELD NOTES" intro="做 GEO 内容策划时，我常在研究、写作和复核之间切换。即使搬来整段对话，交接也有三处容易出错。">
        为什么「把聊天记录全塞给 AI」<br/>反而更难用？
      </Heading>
      <div className="pc-observations">
        {frictions.map(({ title, quote, copy, lesson, icon: Icon, labels }, i) => (
          <article key={title} className="pc-paper">
            <div className="pc-specimen pc-grid" aria-hidden>
              <span className="pc-mono">N° 0{i + 1}</span>
              {labels.map((label, n) => <i key={n}><Icon size={15}/>{label}</i>)}
            </div>
            <div className="pc-observation">
              <h3>{title}</h3><blockquote>{quote}</blockquote>
              <p>{copy}</p><strong><ArrowDownRight size={16}/>{lesson}</strong>
            </div>
          </article>
        ))}
      </div>
    </section>
  );
}

const stages = [
  {
    title: '对话捕获', icon: Inbox, question: '这句话以后还用得上吗？',
    body: '对话结束时，自动把决定、纠偏和经验放入收件箱。记下出处、时间和置信度，给零散信息一个缓冲期，避免一句临时要求直接影响今后的协作。',
    sample: '「这次只给我一页摘要」先记为本次交付要求。',
  },
  {
    title: '定期整理', icon: FolderOpen, question: '它补充了旧结论，还是推翻了旧结论？',
    body: '整理时对照原文和已有条目，合并重复表达，刷新已确认的结论。遇到互相矛盾的说法，保留各自的依据，等待人工判断后再更新正式知识。',
    sample: '发现一页摘要只适用于会前预读，把适用场景补进记录。',
  },
  {
    title: '按需召回', icon: Search, question: '眼前这一步需要什么依据？',
    body: '任务开始前先查项目现状，再找相应的协作方法。只把会改变这次回答的片段带入新对话。若证据不够，就带着具体缺口向我提问。',
    sample: '准备会前材料，取用一页摘要的要求。撰写长篇分析时跳过它。',
  },
  {
    title: '阶段复盘', icon: History, question: '下个项目还能沿用哪条经验？',
    body: '把阶段目标、实际选择和结果放在一起回看。项目特有的条件留在原处，把别处也能使用的判断单独写成方法，并注明哪些情形下需要重新评估。',
    sample: '提炼成一条可复用的提醒，先确认阅读场合，再决定材料篇幅。',
  },
];

const tasks = [
  {
    title: '内容创作', prompt: '写一份给新读者的活动介绍。',
    picks: [null, '已确认的受众与活动信息', '开篇交代读者最关心的问题'],
    skip: '完整讨论和淘汰稿。已有定稿依据，无需重新猜测写作方向。',
  },
  {
    title: '项目复盘', prompt: '回看活动为什么调整了日期。',
    picks: ['原始通知与改期讨论', '变更轨迹与最终决定', null],
    skip: '写作风格和发布模板。此时要还原当时的决策过程，保留原话更有用。',
  },
  {
    title: '方案选型', prompt: '比较两种活动报名方式。',
    picks: ['本期报名需求与预算原文', null, '先看必要条件，再比较维护成本'],
    skip: '往期选型结论。预算和需求变了，旧选择未必适用。',
  },
];

function LayerExplorer() {
  const state = useSelection(1);
  const layer = layers[state.index]!;
  return (
    <div className="pc-layer pc-paper">
      <div className="pc-layer-art pc-grid">
        <span className="pc-mono">FIG. 02　/　{layer.en}</span>
        <PaperStack active={state.index}/>
        <div className="pc-layer-key">{layers.map(({ title }, i) => (
          <span key={title} data-lit={state.index === i}>0{i + 1} {title}</span>
        ))}</div>
      </div>
      <div className="pc-details">
        <h3>三层知识，各自回答一个问题</h3>
        <Switches state={state} label="探索知识层" items={layers.map(layer => layer.title)}/>
        <div aria-live="polite">
          <Glide state={state}>
            <h4>{layer.summary}</h4><p>{layer.copy}</p>
            <div className="pc-example"><span><FileText size={15}/> 邀请函示例</span>{layer.example}</div>
          </Glide>
        </div>
      </div>
    </div>
  );
}

function Lifecycle() {
  const state = useSelection();
  const stage = stages[state.index]!;
  return (
    <div className="pc-cycle">
      <h3>一条记忆的四步日常闭环</h3>
      <Switches state={state} label="查看记忆生命周期" items={stages.map(({ title, icon: Icon }, i) =>
        <><span>0{i + 1}</span><Icon size={18}/>{title}</>)}/>
      <div className="pc-cycle-body" aria-live="polite">
        <Glide state={state}>
          <h4>{stage.question}</h4>
          <div><p>{stage.body}</p><p className="pc-case"><TextQuote size={16}/>{stage.sample}</p></div>
        </Glide>
      </div>
    </div>
  );
}

function Simulator() {
  const state = useSelection();
  const task = tasks[state.index]!;
  return (
    <div className="pc-simulator pc-paper">
      <div className="pc-sim-intro">
        <span className="pc-mono"><Search size={15}/> QUERY-FIRST</span>
        <h3>按需装配模拟器</h3>
        <p>同一个活动，换一种任务，看看哪些材料会进入对话。每层只带走选中的片段。</p>
        <Switches state={state} label="选择任务类型" items={tasks.map(task => task.title)}/>
        <Glide state={state}><blockquote>“{task.prompt}”</blockquote></Glide>
      </div>
      <div className="pc-picks" aria-live="polite">
        {layers.map(({ title, icon: Icon }, i) => (
          <div key={title} className="pc-pick" data-lit={!!task.picks[i]}>
            <span><Icon size={17}/>{title}</span>
            <Glide state={state}>{task.picks[i] ?? '本次跳过'}</Glide>
            {task.picks[i] ? <Check size={17}/> : <Minus size={17}/>}
          </div>
        ))}
        <div className="pc-skip"><b>有意略过</b><Glide state={state}>{task.skip}</Glide></div>
      </div>
    </div>
  );
}

function Architecture() {
  return (
    <section className="pc-act" id="pc-structure">
      <Heading number="03" en="INFORMATION ARCHITECTURE" intro="我把「当时说过什么」「现在以什么为准」「这次应该怎样做」拆开存放。接到任务，AI 先查对应的知识页，再沿双链回到必要的原始材料。">
        分层保存，<em>先查再答。</em>
      </Heading>
      <LayerExplorer/>
      <Lifecycle/>
      <Simulator/>
    </section>
  );
}

const choices = [
  {
    theme: '检索范围', a: '全量语义检索', b: '分层结构 + 按需检索',
    why: '找灵感时，我也希望搜得广。但给定稿补事实，最先要知道的是这句话出自哪里、何时生效、能信到什么程度。先锁定项目和现行结论，再按需回查原文，能说清为什么采纳这一条。',
    cost: '要持续维护索引和双链，也要留意分层可能漏掉的跨项目线索。',
  },
  {
    theme: '写入权限', a: 'AI 直接改写正式知识', b: '收件箱缓冲，再整理合并',
    why: '直接写入能让下一轮对话立刻用上新信息，却可能让半句话覆盖旧决定。先留存候选记录，整理时再去重、核对与合并，出现争议时还能找回判断依据。',
    cost: '新信息有生效延迟。临近交付的变更，需要我主动确认并更新。',
  },
  {
    theme: '知识归属', a: '封闭云端托管数据库', b: '本地 Markdown + 双链',
    why: '我会切换 AI 工具，也要独立阅读。普通文本让人和模型共用一份材料，双链串起结论与出处。借助本地版本快照，误改后可以回滚，迁移时也能带走原文。',
    cost: '同步、备份和链接维护都要自己照看，换工具时还要核对双链能否正确解析。',
  },
];

function Decisions() {
  return (
    <section className="pc-act" id="pc-choices">
      <Heading number="04" en="DESIGN DECISIONS" intro="设计这套系统时，我给自己留了一个检验问题。如果明天 AI 援引今天的某句话，我能否知道它为什么被记住，并且有机会纠正它？">
        哪些事，<em>应该交给记忆？</em>
      </Heading>
      <div className="pc-ledger">
        {choices.map(({ theme, a, b, why, cost }, i) => (
          <article key={theme}>
            <div className="pc-option">
              <span className="pc-mono">取舍 0{i + 1}　/　{theme}</span>
              <p><span>A</span>{a}</p>
              <h3><span>B</span>{b}<Check size={17}/></h3>
            </div>
            <div><p>{why}</p><p className="pc-cost"><b>代价</b>{cost}</p></div>
          </article>
        ))}
      </div>
      <aside className="pc-reflection pc-paper">
        <div>
          <span className="pc-mono"><ShieldCheck size={17}/> HUMAN REVIEW</span>
          <h3>记忆的边界，<br/>由人来划。</h3>
        </div>
        <div>
          <h4>仍然需要我把关的地方</h4>
          <p>知识页能否保持可信，仍取决于定期复核。低置信度推断与敏感偏好一律标记为待确认。单次行为只说明当时的选择，不能据此给人贴上长期标签。</p>
          <h4>下一步，检验它何时会答错</h4>
          <p>我计划建立一组固定问题，事先写明应召回的依据、应排除的旧结论，以及哪些问题必须追问。持续复测召回准确率，同时在不同设备上检查更新能否及时同步、冲突能否被发现。</p>
        </div>
      </aside>
      <a className="pc-return" href="#pc-start">回到装配台 <ArrowRight size={16}/></a>
    </section>
  );
}

export default function PersonalContextOS({ project, prev, next }: ExperienceProps) {
  return (
    <article data-project-slug={project.slug} data-bg={getThemePreset(project.theme).bg} data-accent={project.accentColor} className="relative z-10 min-h-screen overflow-x-clip pt-24 sm:pt-28 pc-site">
      <div className="pc-room">
        <Hero/>
        <Chapters/>
        <Workbench/>
        <Friction/>
        <Architecture/>
        <Decisions/>
      </div>
      <ExperienceFooterNav project={project} prev={prev} next={next} />
    </article>
  );
}
