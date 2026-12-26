'use client';

import { memo, useEffect, useLayoutEffect, useRef, useState, type ReactNode } from 'react';
import {
  ArrowDownRight, ArrowRight, AudioLines, ChevronLeft, ChevronRight, Clapperboard, CodeXml,
  Film, Layers3, Pause, Play, ScanLine, Shapes, StepBack, StepForward, Type, Volume2, VolumeX,
} from 'lucide-react';
import { ExperienceFooterNav, type ExperienceProps } from '../ExperienceFooterNav';
import { getThemePreset } from '@/content/themes';
import { withBasePath } from '@/lib/basePath';
import './styles.css';

const fps = 60;
const lengthInFrames = 16 * fps;
// Seek inside the frame to avoid rounding onto its predecessor in either container.
const seekTime = (frame: number) => (frame + .5) / fps;
const mediaFrame = (media: HTMLVideoElement) => Math.min(lengthInFrames - 1, Math.floor(media.currentTime * fps + .0001));
const pad = (n: number) => String(n).padStart(2, '0');
function timecode(frame: number) {
  return [Math.floor(frame / 216000), Math.floor(frame / 3600) % 60, Math.floor(frame / fps) % 60, frame % fps].map(pad).join(':');
}

const scenes = [
  ['FORM', '轮廓入场', '先让短句占满黑场。柚子从字间升起，果皮接住第一束光，观众这时才看清主角。'],
  ['PULSE', '光影切拍', '切开的果肉带出水花，一道竖光扫过瓶身。用同一抹金色，接住两种截然不同的材质。'],
  ['ARRAY', '节奏阵列', '从倒入杯中的液体，切到逆光里的微粒。画框逐个叠入，把前面的细节压进一个重拍。'],
  ['MASTER', '产品定版', '镜头停在瓶身，让短句依次落下。最后留出一段静止时间，给观众读完名字、记住包装。'],
] as const;

const tracks = [
  { icon: Type, label: '结构化脚本', cuts: [0, 25, 50, 75, 100] },
  { icon: Shapes, label: '可编程视觉组件', cuts: [0, 12, 25, 39, 50, 59, 68, 75, 100] },
  { icon: AudioLines, label: '音画节拍编排', cuts: [0, 100] },
  { icon: Film, label: '4K60 母版渲染', cuts: [0, 100] },
];

const chapters = [
  ['av-monitor', '片场监视器'], ['av-friction', '剪辑痛点'],
  ['av-pipeline', '视听管线'], ['av-decisions', '创作取舍'],
] as const;

function Selector({ active, label, children, variant }: {
  active: number; label: string; children: ReactNode; variant: string;
}) {
  const strip = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    const root = strip.current!;
    const cursor = root.firstElementChild as HTMLElement;
    const items = Array.from(root.querySelectorAll('button, a'));
    const selected = items[active] as HTMLElement;
    const measure = () => {
      cursor.style.width = selected.offsetWidth + 'px';
      cursor.style.height = selected.offsetHeight + 'px';
      cursor.style.transform = `translate3d(${selected.offsetLeft}px,${selected.offsetTop}px,0)`;
    };
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(root);
    items.forEach(item => observer.observe(item));
    return () => observer.disconnect();
  }, [active]);
  return (
    <div className={`av-select av-${variant}`} role="group" aria-label={label} ref={strip}>
      <i aria-hidden="true" className="av-indicator"/>{children}
    </div>
  );
}

function useSelection() {
  const [selection, set] = useState({ index: 0, direction: 1 });
  function select(index: number) {
    set(old => old.index === index ? old : { index, direction: index > old.index ? 1 : -1 });
  }
  return { index: selection.index, select, glide: selection.direction > 0 ? 'av-forward' : 'av-back' };
}

function ChapterNav() {
  const [active, setActive] = useState(0);
  useEffect(() => {
    const sections = chapters.map(([id]) => document.getElementById(id)!);
    const update = () => {
      const line = Math.max(175, window.innerHeight * .3);
      const index = sections.filter(section => section.getBoundingClientRect().top <= line).length - 1;
      setActive(Math.max(index, 0));
    };
    update();
    window.addEventListener('scroll', update, { passive: true });
    window.addEventListener('resize', update);
    return () => {
      window.removeEventListener('scroll', update);
      window.removeEventListener('resize', update);
    };
  }, []);
  return (
    <nav className="av-chapters av-glass" aria-label="工坊章节">
      <Selector variant="chapter-list" active={active} label="选择章节">
        {chapters.map(([id, title], i) => (
          <a key={id} href={'#' + id} aria-current={i === active ? 'location' : undefined}
            onClick={event => {
              if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
              event.preventDefault();
              document.getElementById(id)?.scrollIntoView({
                behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'instant' : 'smooth',
              });
            }}><span>0{i + 1}</span>{title}</a>
        ))}
      </Selector>
    </nav>
  );
}

const MotionArt = memo(function MotionArt({ scene }: { scene: number }) {
  return (
    <svg className="av-art" viewBox="0 0 960 540" aria-hidden="true">
      <defs>
        <radialGradient id="av-light" cx=".59" cy=".45" r=".6">
          <stop stopColor="#703315" /><stop offset=".46" stopColor="#301b12" /><stop offset="1" stopColor="#090a0c" />
        </radialGradient>
        <linearGradient id="av-gold" x1="0" y1="0" x2="1" y2=".85">
          <stop stopColor="#7c290e" /><stop offset=".23" stopColor="#ff8b21" /><stop offset=".4" stopColor="#fff8dc" />
          <stop offset=".6" stopColor="#ffae31" /><stop offset=".82" stopColor="#bc4715" /><stop offset="1" stopColor="#ffd897" />
        </linearGradient>
        <pattern id="av-grid" width="60" height="60" patternUnits="userSpaceOnUse">
          <path d="M60 0H0V60" stroke="#fff" opacity=".09" fill="none" />
        </pattern>
      </defs>
      <rect width="960" height="540" fill="url(#av-light)" />
      <g className="av-camera">
        <rect x="-120" y="-120" width="1200" height="780" fill="url(#av-grid)" />
        <g transform="translate(553 257)" fill="none" stroke="url(#av-gold)" strokeWidth="1.8">
          <g className="av-sculpture">
            {Array.from({ length: 84 }, (_, i) => {
              const t = i / 83;
              const a = t * Math.PI * 2;
              const angle = Math.round(360 * t);
              const x = Math.round(168 * Math.cos(a));
              const y = Math.round(144 * Math.sin(a));
              if (scene === 1) return <ellipse key={i} rx={80 + i * 3} ry={18 + i * 1.9} transform={`rotate(${i * 2.2})`} />;
              if (scene === 2) return <rect key={i} x="-134" y="-134" width="268" height="268" rx="18" transform={`translate(${i * 5 - 210} ${Math.round(66 * Math.sin(a))}) rotate(${angle / 3})`} />;
              if (scene === 3) return <rect key={i} x="-230" y="-130" width="460" height="260" rx="8" transform={`rotate(${angle / 4}) scale(${.42 + t * .98})`} />;
              return <ellipse key={i} rx="128" ry={40 + Math.round(30 * Math.sin(a * 3))} transform={`translate(${x} ${y}) rotate(${angle * 1.5 - 16})`} />;
            })}
          </g>
        </g>
      </g>
      <path d="M0 69H960M0 471H960M480 256V284M466 270H494" stroke="#fff" opacity=".32" fill="none"/>
      <path d="M36 74V36H95M865 36H924V74M36 466V504H95M865 504H924V466" stroke="#fff" strokeWidth="2" fill="none" opacity=".7"/>
      <g fill="#fff6e7">
        <text x="75" y="327" fontFamily="monospace" fontSize="15" letterSpacing="4">MOTION STUDY　/　0{scene + 1}</text>
        <text x="68" y="431" fontSize="116" fontFamily="Helvetica Neue, sans-serif" fontWeight="800" letterSpacing="-8">{scenes[scene]![0]}</text>
      </g>
      <g className="av-beats" fill="#ffc469">
        {Array.from({ length: 60 }, (_, i) => <rect key={i} x={640 + i * 4} y="-16" width="2.3" height="32" />)}
      </g>
    </svg>
  );
});

function SceneMark({ index }: { index: number }) {
  return (
    <svg viewBox="-30 -24 60 48" fill="none" stroke="currentColor" strokeWidth=".85" aria-hidden="true">
      {Array.from({ length: 12 }, (_, i) => {
        if (index === 0) return <ellipse key={i} rx="20" ry="9" transform={`rotate(${i * 15})`}/>;
        if (index === 1) return <path key={i} d={`M-28 ${i-6} Q-16 -36 0 ${i-6} T28 ${i-6}`}/>;
        if (index === 2) return <rect key={i} x="-13" y="-13" width="26" height="26" transform={`translate(${i*2-11} 0) rotate(${i*8})`}/>;
        return <rect key={i} x={-24+i*1.6} y={-16+i} width={48-i*3.2} height={32-i*2}/>;
      })}
    </svg>
  );
}

// Normalized RMS levels of the supplied 16 s mix, in 50 ms windows.
const mixLevels = [
  8, 14, 20, 16, 9, 9, 8, 14, 10, 10, 13, 10, 13, 8, 7, 12, 17, 44, 27, 48,
  37, 16, 10, 7, 45, 42, 37, 24, 10, 15, 40, 42, 34, 33, 15, 19, 18, 39, 31, 19,
  17, 16, 16, 12, 12, 9, 8, 6, 21, 37, 35, 16, 17, 22, 35, 47, 34, 25, 12, 16,
  19, 12, 12, 19, 13, 18, 12, 14, 19, 16, 13, 6, 7, 8, 9, 15, 18, 23, 22, 31,
  42, 42, 21, 19, 17, 23, 42, 44, 40, 22, 21, 41, 39, 21, 18, 15, 17, 41, 24, 21,
  25, 23, 16, 18, 19, 14, 17, 17, 23, 29, 28, 21, 19, 42, 40, 28, 14, 33, 38, 35,
  29, 23, 12, 11, 43, 45, 38, 24, 32, 39, 30, 25, 12, 18, 15, 24, 35, 35, 31, 29,
  25, 22, 27, 21, 11, 15, 29, 30, 25, 21, 19, 18, 19, 18, 17, 14, 9, 18, 22, 18,
  19, 14, 19, 16, 38, 24, 18, 48, 41, 24, 17, 42, 45, 44, 24, 15, 25, 27, 23, 18,
  18, 33, 41, 18, 26, 27, 20, 25, 34, 35, 21, 18, 14, 15, 13, 18, 23, 23, 22, 45,
  43, 27, 23, 34, 42, 38, 43, 40, 18, 16, 26, 15, 33, 37, 18, 21, 28, 33, 31, 25,
  21, 17, 18, 17, 15, 23, 23, 17, 21, 21, 16, 9, 8, 9, 11, 14, 17, 22, 22, 29,
  33, 35, 27, 22, 26, 26, 18, 39, 35, 26, 22, 13, 18, 35, 35, 36, 42, 37, 19, 17,
  20, 28, 18, 22, 28, 26, 24, 23, 19, 21, 41, 41, 44, 46, 34, 22, 14, 31, 39, 32,
  25, 28, 24, 29, 26, 17, 17, 26, 25, 21, 14, 12, 20, 23, 23, 22, 18, 19, 15, 12,
  17, 12, 21, 25, 17, 15, 13, 11, 9, 9, 7, 6, 9, 8, 4, 3, 3, 3, 2, 2,
];

const Wave = memo(function Wave({ excerpt = false }: { excerpt?: boolean }) {
  const levels = excerpt ? mixLevels.slice(120, 168) : mixLevels;
  const bars = levels.map((h, i) => `M${i*3+1} ${50-h}v${2*h}`);
  return (
    <svg viewBox={`0 0 ${levels.length * 3} 100`} preserveAspectRatio="none" aria-hidden="true">
      <path d={bars.join('')} stroke="currentColor" strokeWidth="2"/>
    </svg>
  );
});

function Monitor({ video }: { video: ExperienceProps['project']['video'] }) {
  const [source, setSource] = useState(video?.mp4Url || video?.webmUrl);
  const [preview, setPreview] = useState(false);
  const [playing, setPlaying] = useState(false);
  const [muted, setMuted] = useState(true);
  const { index: scene, select, glide } = useSelection();
  const isArt = preview || !source;
  const clip = useRef<HTMLVideoElement>(null);
  const screen = useRef<HTMLDivElement>(null);
  const current = useRef(0);
  const previewStart = useRef(0);
  const readout = useRef<HTMLOutputElement>(null);
  const slider = useRef<HTMLInputElement>(null);
  const head = useRef<HTMLDivElement>(null);
  const cue = useRef<HTMLSpanElement>(null);

  useEffect(() => {
    const media = clip.current;
    if (!media) return;
    const fallback = () => {
      setPlaying(false);
      setSource(source !== video?.webmUrl ? video?.webmUrl : undefined);
    };
    // A failed preload can precede hydration and the first event listener.
    if (media.error) fallback();
    media.addEventListener('error', fallback);
    return () => media.removeEventListener('error', fallback);
  }, [source, video?.webmUrl]);

  function paint(frame: number) {
    current.current = frame;
    const stamp = timecode(frame);
    readout.current!.textContent = stamp;
    slider.current!.value = String(frame);
    slider.current!.setAttribute('aria-valuetext', stamp);
    head.current!.style.transform = `translate3d(${100 * frame / lengthInFrames}cqw,0,0)`;
    const index = Math.floor(frame / (lengthInFrames / 4));
    if (index !== scene) select(index);
    if (!isArt) return;
    const t = frame / fps;
    const beat = (1 + Math.cos(t * Math.PI * 4)) / 2;
    screen.current?.querySelector('.av-sculpture')?.setAttribute('transform',
      `rotate(${t * 22.5}) scale(${1 + beat * .045} ${.84 + .16 * Math.sin(t * Math.PI / 2)})`);
    screen.current?.querySelectorAll('.av-beats rect').forEach((bar, i) => {
      const level = .08 + (.45 + beat * .55) * Math.abs(Math.sin(i * 2.2 + t * 6) * Math.cos(i * .19 - t * 4));
      bar.setAttribute('transform', `translate(0 421) scale(1 ${level})`);
    });
  }

  useLayoutEffect(() => {
    paint(current.current);
    if (!playing) return;
    // Both views share the media clock. Only a missing source needs a synthetic clock.
    previewStart.current = performance.now() - current.current * 1000 / fps;
    let raf = 0;
    function tick(now: number) {
      const media = clip.current;
      const frame = media ? mediaFrame(media)
        : Math.floor(Math.max(0, now - previewStart.current) * fps / 1000) % lengthInFrames;
      if (frame !== current.current) paint(frame);
      raf = requestAnimationFrame(tick);
    }
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  });

  useEffect(() => {
    const reduce = matchMedia('(prefers-reduced-motion: reduce)');
    const stop = () => {
      if (reduce.matches) {
        clip.current?.pause();
        setPlaying(false);
      }
    };
    reduce.addEventListener('change', stop);
    return () => reduce.removeEventListener('change', stop);
  }, []);

  function seek(frame: number) {
    const target = Math.max(0, Math.min(frame, lengthInFrames - 1));
    if (clip.current) clip.current.currentTime = seekTime(target);
    else previewStart.current = performance.now() - target * 1000 / fps;
    paint(target);
  }

  function step(delta: number) {
    clip.current?.pause();
    setPlaying(false);
    seek(current.current + delta);
  }

  async function toggle() {
    const media = clip.current;
    if (!media) return setPlaying(!playing);
    if (!media.paused) {
      media.pause();
      paint(mediaFrame(media));
      return;
    }
    try {
      await media.play();
    } catch {
      setPlaying(false);
    }
  }

  return (
    <div className="av-console av-glass">
      <div className="av-deck">
        <div className="av-player">
          <div className="av-toolbar">
            <span className="av-mono"><i className="av-lamp"/> PROGRAM <b>/ 01</b></span>
            <Selector active={Number(isArt)} label="实时片源 / 代码预览" variant="source">
              <button disabled={!source} aria-pressed={!isArt} onClick={() => setPreview(false)}><Clapperboard/>实拍渲染成片</button>
              <button aria-pressed={isArt} onClick={() => setPreview(true)}><CodeXml/>代码几何预演</button>
            </Selector>
          </div>
          <div ref={screen} className="av-screen">
            {video && source && (
              <video key={source} ref={clip} width={1920} height={1080} poster={withBasePath(video.thumbnailUrl)}
                preload="metadata" playsInline loop muted={muted} src={withBasePath(source)}
                aria-label="柚子商业动效展示片" aria-hidden={isArt}
                onLoadedMetadata={event => {
                  if (current.current) event.currentTarget.currentTime = seekTime(current.current);
                }}
                onPlay={() => setPlaying(true)} onPause={() => setPlaying(false)}
              />
            )}
            {isArt && <MotionArt scene={scene}/>}
            <button className="av-surface" onClick={toggle} aria-label={playing ? '暂停展示片' : '播放展示片'}/>
          </div>
          <div className="av-transport">
            <button aria-label="上一帧" onClick={() => step(-1)}><StepBack/></button>
            <button className="av-play" aria-label={playing ? '暂停' : '播放'} onClick={toggle}>
              {playing ? <Pause fill="currentColor"/> : <Play fill="currentColor"/>}
            </button>
            <button aria-label="下一帧" onClick={() => step(1)}><StepForward/></button>
            <output aria-live="off" aria-label="时码" ref={readout}>00:00:00:00</output>
            <span className="av-rate">@ 60fps</span>
            <span className="av-res">{source ? isArt ? 'SVG / 16:9' : '1920 × 1080' : '片源不可用 · 代码预演'}</span>
            {source && <button onClick={() => setMuted(!muted)} aria-label={muted ? '取消静音' : '静音'}>
              {muted ? <VolumeX/> : <Volume2/>}
            </button>}
          </div>
        </div>
        <aside className="av-inspector">
          <div className="av-mono av-index"><Layers3 size={15}/> SCENE INDEX <b>16 SEC</b></div>
          <Selector active={scene} label="镜头定位" variant="scenes">
            {scenes.map(([title, label], i) => (
              <button key={title} aria-pressed={scene === i} onClick={() => seek(i * 4 * fps)}>
                <SceneMark index={i}/>
                <span>{title}<small>{label}</small></span>
                <b>00:{pad(i * 4)}</b>
              </button>
            ))}
          </Selector>
          <div className="av-notes">
            <div className="av-mono"><ScanLine size={15}/> 镜头手记 <b>0{scene + 1} / 04</b></div>
            <p key={scene} className={glide}>{scenes[scene]![2]}</p>
          </div>
        </aside>
      </div>
      <section className="av-timeline" aria-label="从脚本到母版的多轨时间线">
        <div className="av-ruler av-mono"><span>SEQ. 01</span><div>{[0,4,8,12,16].map(n => <span key={n}>00:{pad(n)}</span>)}</div></div>
        {tracks.map(({ icon: Icon, label, cuts }, row) => (
          <div className="av-track" key={label}>
            <span><Icon size={14}/>{label}</span>
            <div>{cuts.slice(0,-1).map((cut, i) => (
              <i key={cut} style={{ left: cut + '%', width: (cuts[i+1]! - cut) + '%' }}>
                {row === 0 && scenes[i]![0]}{row === 2 && <Wave/>}
              </i>
            ))}</div>
          </div>
        ))}
        <div className="av-scrub">
          <div ref={head} className="av-head"/>
          <span className="av-cue" aria-hidden="true" ref={cue}/>
          <input type="range" ref={slider} min="0" max={lengthInFrames-1} defaultValue="0" aria-label="拖动时间线逐帧定位"
            onPointerMove={event => {
              const { left, width } = event.currentTarget.getBoundingClientRect();
              const ratio = Math.max(0, Math.min(1, (event.clientX - left) / width));
              cue.current!.style.left = `clamp(48px, ${100 * ratio}%, 100% - 48px)`;
              cue.current!.textContent = timecode(Math.round(ratio * (lengthInFrames - 1)));
            }}
            onChange={event => seek(event.currentTarget.valueAsNumber)}/>
        </div>
      </section>
    </div>
  );
}

const anchors = [
  ['4K 60fps', '逐帧确定性渲染', '画幅、帧率与动效曲线全局锁定，同一帧可以反复检查。'],
  ['音画锁拍', '用音频长度定切点', '先测量旁白，再反推镜头边界、字幕入出点与转场位置。'],
  ['双轨交付', '成片与草稿同行', '一份可以直接发布，一份保留剪辑空间，交给人做最后的精修。'],
  ['改配置即重生', '一份脚本，多种版本', '改一行文案或一组配色，关联镜头随之重排，省去逐轨搬动。'],
];

function Heading({ act, caption, title, children }: { act: string; caption: string; title: string; children: ReactNode }) {
  return (
    <header className="av-heading">
      <div className="av-mono"><span>ACT {act}</span> {caption}<i/></div>
      <h2>{title}<em>.</em></h2>
      <p>{children}</p>
    </header>
  );
}

const frictions = [
  ['SYNC', '改一句词，牵动整条时间轴', '一版旁白读得更慢，原本落在“冷榨”上的切镜，可能提前落在一次换气上。换个语种，字幕还得重新断行。为了追回一个重音，我要逐条挪动字幕、转场和动效关键帧，再从头播放，确认后面的镜头有没有跟着跑偏。'],
  ['IDENTITY', '抽到好画面，未必能交片', '我用 AI 生成画面来试光线、找气氛。可把同一只瓶子放进连续三个镜头，标签可能变形，细字可能乱码，琥珀色也可能偏红。商业展示要求观众认出同一件产品。定版时，我把包装、字标、色值和安全边距单独锁住。'],
  ['REVIEW', '等到成片，才看见分歧', '如果脚本、配音、选材和渲染一次跑到底，审片时一句“看不懂这里”，很难追到具体原因。是卖点没讲清，还是画面晚了一拍？我需要在投入高成本渲染前，就能单独听一句话、看一张关键帧，决定这一镜值不值得做。'],
];

function Study({ index }: { index: number }) {
  return (
    <svg className="av-study" viewBox="0 0 320 168" fill="none" aria-hidden="true">
      <path d="M12 22v-10h10m276 0h10v10M12 146v10h10m276 0h10v-10" stroke="#ffffff59"/>
      {index === 0 && <>
        {Array.from({ length: 4 }, (_, j) => (
          <g key={j} transform={`translate(0 ${33+j*29})`}>
            <path d="M35 0h250" stroke="#ffffff22"/>
            <rect x={46+j*4} y="-8" width={80+j*8} height="16" fill="#7c858f" opacity=".42"/>
            <rect x={138+j*12} y="-8" width={122-j*12} height="16" fill="#f59e0b" opacity={1-j*.19}/>
            <path d={`M${138+j*12} -8v16`} stroke="#ffd38e" strokeWidth="2"/>
          </g>
        ))}
        <path d="M138 18v129M138 147h36" stroke="#ffbe5c" strokeDasharray="3 3"/>
        <path d="M132 14h12l-6 9Z" fill="#ffc773"/>
      </>}
      {index === 1 && <>
        {[-1,0,1].map(n => <g key={n} transform={`translate(${160+n*53} 84) rotate(${n*9})`} stroke={n ? '#9a9fa9' : '#ffbd51'}>
          <rect x="-54" y="-53" width="108" height="106" opacity=".65"/>
          <circle r="34" strokeDasharray={n ? '3 3' : undefined}/>
          {Array.from({length: 10}, (_, i) => <ellipse key={i} rx={5+i*3} ry="34" opacity={n ? .28 : .8}/>)}
        </g>)}
        <path d="M160 11v146M35 84h250" stroke="#f7ac3a" strokeDasharray="2 4"/>
      </>}
      {index === 2 && <>
        <path d="M18 84h284" stroke="#ffb33c" strokeDasharray="3 4"/>
        {[40,280].map(x => <circle key={x} cx={x} cy="84" r="5" fill="#ffb33c"/>)}
        {Array.from({ length: 16 }, (_, i) => <path key={i} d="M160 21l63 32v62l-63 32-63-32V53Z" transform={`translate(0 ${i*4}) scale(1 ${1-i*.047})`} stroke="#e59933" opacity=".57"/>)}
        <path d="M97 53l63 32 63-32v62l-63 32-63-32Z" fill="#141515" stroke="#ffbe5c"/>
        <path d="M160 85v62" stroke="#ffbe5c"/>
      </>}
    </svg>
  );
}

function Friction() {
  return (
    <section id="av-friction" className="av-act">
      <Heading act="02" caption="THE COST OF RECUTS" title="传统剪辑的隐形泥潭">
        做商业短片时，我最怕听到的修改意见很短。“结尾再加半句。”第一版的手工剪辑很自由，到了第二版，几个字就足以暴露整套流程里最费时间的地方。
      </Heading>
      <div className="av-studies">
        {frictions.map(([key, title, copy], i) => (
          <article className="av-glass" key={key}>
            <Study index={i}/>
            <div className="av-mono">痛点 0{i+1}　/　{key}</div>
            <h3>{title}</h3><p>{copy}</p>
          </article>
        ))}
      </div>
    </section>
  );
}

const stages = [
  {
    name: '结构化分镜脚本', short: '分镜脚本', tag: 'SHOT PLAN',
    title: '先写清楚，这一镜让人看什么',
    body: '拿瓶身扫光这一镜来说，我想让观众先认出轮廓，再看清玻璃质感。于是把旁白、镜头意图、素材位置、画面组件和节奏锚点拆成独立字段。每一镜都有自己的编号，换一句话时，仍然能找到它对应的画面。',
    review: '把声音关掉，单看分镜。如果看不出卖点，先换镜头，再谈动效。',
    handoff: '分镜表 + 素材清单',
  },
  {
    name: '真实音频驱动时间轴', short: '音频锁拍', tag: 'AUDIO CLOCK',
    title: '让最后一个音节决定切点',
    body: '先生成并听完配音，测量每句真实时长，把呼吸和句尾留白一起排进时间线。以每秒 60 帧为例，一句 2.4 秒的旁白占 144 帧。按累计时间换算每个切点，相邻镜头共用同一条边界，避免逐句取整让误差越积越多。',
    review: '听重音、看字幕。关键词落下时，光带应该刚好扫到瓶身，尾音也要留全。',
    handoff: '镜头帧表 + 字幕入出点',
  },
  {
    name: '可编程视觉组件库', short: '视觉组件', tag: 'FRAME SYSTEM',
    title: '把光、字和运动拆开来调',
    body: '我用 React 和 Remotion 编写排版卡、数据动效、界面高亮与物理弹簧转场。扫光读当前帧，标题读文字长度，两者共享画幅与安全区。换成长标题时，先按规则折行，再检查瓶身有没有被挡住，光带依旧可以独立调速。',
    review: '挑出运动幅度最大的一帧，检查字距、遮挡和边缘，再以正常速度看回弹是否抢戏。',
    handoff: '组件参数 + 可审关键帧',
  },
  {
    name: '确定性母版与草稿双输出', short: '双轨输出', tag: 'TWO OUTPUTS',
    title: '一张帧表，交到两种人手里',
    body: '发布端按同一张帧表逐帧渲染 3840 × 2160 母版。剪辑端接收带素材位置、时间区间和字幕的工程草稿。遇到无法原样迁移的程序动效，就把它预渲染为独立片段，让剪辑师仍然能改前后切点和声音。',
    review: '抽查首尾帧和转场交界，再实际打开草稿，确认素材可用、字幕可改、声音对齐。',
    handoff: '4K60 母版 + 可编辑草稿',
  },
];

function Bottle() {
  return (
    <g fill="none" stroke="currentColor">
      <path d="M-26-80h52v27q0 7 9 11Q52-36 52-15V83Q52 94 41 94h-82Q-52 94-52 83V-15q0-21 17-27 9-4 9-11Z" fill="#171512"/>
      {Array.from({length: 15}, (_, i) => {
        const x = Math.round(51*Math.sin((i-7)*.198));
        return <path key={i} d={`M${x/2} -59 C${x/2} -36 ${x} -52 ${x} -13 V88`} opacity=".48"/>;
      })}
      {[-80,-60,-54,-14,82,88].map(y => <ellipse key={y} cy={y} rx={y < -50 ? 26 : 52} ry={y < -50 ? 4 : 6}/>)}
      <rect x="-46" y="12" width="92" height="48" fill="#181715"/>
      <text y="43" textAnchor="middle" stroke="none" fill="currentColor" fontSize="19" letterSpacing="4">YUZU</text>
    </g>
  );
}

function StageDiagram({ index }: { index: number }) {
  return (
    <figure className="av-diagram" aria-label="瓶身扫光镜头的流程示意">
      <div className="av-mono"><ScanLine size={15}/> 分镜示意 <b>{stages[index]!.tag}</b></div>
      <svg viewBox="0 0 420 230" aria-hidden="true">
        {index === 0 && <>
          <g transform="translate(314 106)"><Bottle/></g>
          {['旁白　 凝住这一束光', '意图　 呈现瓶身质感', '组件　 轮廓 / 扫光', '锚点　 “光”字落下'].map((s,i) => (
            <g key={s} transform={`translate(20 ${43+i*45})`}>
              <text fill="#e1e3e7" fontSize="14">{s}</text>
              <path d="M0 14h176l19 -14h25" stroke="currentColor" fill="none" opacity=".5"/>
              <circle cx="220" r="2.5" fill="currentColor"/>
            </g>
          ))}
        </>}
        {index === 1 && <>
          <svg x="24" y="36" width="372" height="86"><Wave excerpt/></svg>
          <path d="M24 24v148m372 0V24M24 190h372" stroke="currentColor" fill="none"/>
          <rect x="24" y="130" width="372" height="42" fill="#f59e0b22"/>
          <text x="210" y="157" textAnchor="middle" fill="#ffe5b8">凝　住　这　一　束　光</text>
          <path d="M300 20v154" stroke="#ffc46c" strokeDasharray="3 3"/>
          <text x="210" y="215" textAnchor="middle" fill="currentColor">2.40 s　×　60 fps　＝　144 f</text>
        </>}
        {index === 2 && <>
          {[0,1,2].map(i => <g key={i} transform={`translate(${90+i*118} 110) skewY(-14) scale(.85)`}>
            <rect x="-80" y="-100" width="160" height="200" stroke="#9d8056" fill="#16181b"/>
            {i === 0 ? <Bottle/> : i === 1 ? <path d="M-15-100h28v200h-28Z" fill="#ffbc50"/> :
              <text textAnchor="middle" fill="currentColor" fontSize="25" fontWeight="700">PURE.</text>}
          </g>)}
        </>}
        {index === 3 && <>
          <g transform="translate(72 112) scale(.77)"><Bottle/></g>
          <path d="M120 115h40v-60h48m-48 60v60h48" stroke="currentColor" fill="none"/>
          {[0,1].map(i => <g key={i} transform={`translate(210 ${15+i*120})`}>
            <rect width="182" height="80" rx="3" stroke="#af8041" fill="#211c15"/>
            <text x="91" y="36" textAnchor="middle" fontSize="18" fill="#fff1db">{i ? '剪辑工程草稿' : '4K60 母版'}</text>
            <text x="91" y="59" textAnchor="middle" fontSize="12" fill="currentColor">{i ? 'EDITABLE TRACKS' : '3840 × 2160'}</text>
          </g>)}
        </>}
      </svg>
      <figcaption>输出　<ArrowRight size={15}/>{stages[index]!.handoff}</figcaption>
    </figure>
  );
}

const presets = [
  {
    name: '极简科技发布', seconds: 4, split: [48, 144, 48], pace: [10, 86, 54, 39, 35, 34, 35, 60, 8],
    recipe: '轮廓显影 / 单点高亮 / 参数定格',
    note: '开场迅速勾出产品轮廓，中段只强调一个功能。把最长的停留留给参数，让观众能在下一镜之前读完数字。',
  },
  {
    name: '暖光品牌叙事', seconds: 6, split: [108, 156, 96], pace: [6, 15, 36, 56, 68, 61, 41, 20, 6],
    recipe: '柔光渐入 / 材质推近 / 字标淡出',
    note: '拉长扫光经过玻璃的时间，让反光缓慢铺满瓶身。光线最亮时才显出字标，收尾多留一次呼吸，让情绪落稳。',
  },
  {
    name: '高密度数据快剪', seconds: 2, split: [24, 60, 36], pace: [12, 91, 23, 84, 19, 94, 29, 73, 11],
    recipe: '数字跳切 / 连续对比 / 结论落版',
    note: '用短促的动作依次带出数字和对比关系，最后让结论静止。若数字位数增加，优先延长读数时间，少做一次跳切。',
  },
];

function Rhythm() {
  const { index, select, glide } = useSelection();
  const preset = presets[index]!;
  const budget = preset.seconds * fps;
  const points = preset.pace.map((level, i) => [i*65, 116-level] as const);
  const curve = points.slice(1).map(([x,y], i) => `C${x-32} ${points[i]![1]} ${x-32} ${y} ${x} ${y}`).join(' ');
  return (
    <section className="av-rhythm av-glass" aria-label="参数联动预览卡">
      <div className="av-rhythm-top">
        <h3>参数联动预览<small>模拟单镜 · 60 fps</small></h3>
        <Selector active={index} label="视觉节奏预设" variant="presets">
          {presets.map(({ name }, i) => <button key={name} aria-pressed={index === i} onClick={() => select(i)}>{name}</button>)}
        </Selector>
      </div>
      <div className="av-simulation">
        <div className="av-plot">
          <div className="av-mono">运动强度 <b>0 — {preset.seconds}.00 s</b></div>
          <svg viewBox="0 0 520 130" preserveAspectRatio="none" aria-label="镜头节奏曲线" role="img">
            <defs><linearGradient id="av-fade" x2="0" y2="1"><stop stopColor="#f59e0b" stopOpacity=".4"/><stop offset="1" stopColor="#f59e0b" stopOpacity="0"/></linearGradient></defs>
            <path d={`M0 ${points[0]![1]} ${curve}V130H0Z`} fill="url(#av-fade)"/>
            <path d={`M0 ${points[0]![1]} ${curve}`} stroke="#ffb438" strokeWidth="2" fill="none"/>
            {points.map(([x,y]) => <circle key={x} cx={x} cy={y} r="3.5" fill="#181611" stroke="#ffd68e" strokeWidth="2"/>)}
          </svg>
          <div className="av-split">
            {preset.split.map((frames, i) => <span key={i} style={{ flexGrow: frames / budget }}>{['入场','展开','收束'][i]} {frames}f</span>)}
          </div>
        </div>
        <div className={`av-recipe ${glide}`} key={index} aria-live="polite">
          <span className="av-mono">模拟帧预算</span>
          <strong>{budget}<small> FRAMES</small></strong>
          <h4>{preset.recipe}</h4><p>{preset.note}</p>
        </div>
      </div>
    </section>
  );
}

function Pipeline() {
  const { index, select, glide } = useSelection();
  const stage = stages[index]!;
  return (
    <section className="av-act" id="av-pipeline">
      <Heading act="03" caption="PIPELINE EXPLORER" title="四层解耦的代码化视听管线">
        我把一条片子拆成四个可以单独验收的阶段。沿着样片里的一束扫光往下看，同一个创意会从一句分镜说明，变成可测量的时间、可调整的画面和两份用途不同的交付物。
      </Heading>
      <div className="av-workbench av-glass">
        <Selector active={index} label="视听管线阶段" variant="stages">
          {stages.map(({ name, short }, i) => (
            <button key={name} aria-label={name} aria-pressed={i === index} onClick={() => select(i)}>
              <span>0{i+1}</span><b>{name}</b><small>{short}</small>
            </button>
          ))}
        </Selector>
        <div key={index} className={`av-stage ${glide}`}>
          <StageDiagram index={index}/>
          <div className="av-stage-copy">
            <div className="av-mono">0{index+1}　/　{stage.name}</div>
            <h3>{stage.title}</h3>
            <p>{stage.body}</p>
            <div className="av-review"><b>审片点</b><p>{stage.review}</p></div>
          </div>
        </div>
        <div className="av-stepper">
          <span className="av-mono">STAGE　0{index+1} / 04</span>
          <button onClick={() => select((index + 3) % 4)} aria-label="上一阶段"><ChevronLeft size={17}/></button>
          <button onClick={() => select((index + 1) % 4)}>下一阶段 <ChevronRight size={17}/></button>
        </div>
      </div>
      <Rhythm/>
    </section>
  );
}

const decisions = [
  ['时间由谁决定', '先估时长，再填配音', '先听声音，再算帧数',
    '估时适合讨论粗剪结构，却听不见一句话里的迟疑、强调和换气。假设结尾多读半秒，按 60 帧算，就要给声音多留 30 帧。我会先听新增的半秒落在哪里，再决定延长产品停留，还是把切点移到下一次呼吸。硬把声音压回旧长度，往往也把语气压平了。'],
  ['工程保存在哪里', '围绕桌面工程格式组织内容', '独立内容模型，按需导出',
    '直接写进剪辑软件，上手快、调细节也直观。但换一台机器或换一种工程格式，原来的镜头关系未必能完整带走。我把台词、素材标识和帧区间放在独立数据里，让导出端适配不同格式。代价是多维护一层转换，换来的是剪辑师能用熟悉的工具继续精修。'],
  ['最后一票留给谁', '从文案到发布全程无人值守', '脚本、素材、成片三次人工审看',
    '自动排版可以让每行字都放得下，却判断不了观众有没有时间看懂。脚本阶段我会删掉没有画面支撑的承诺，素材阶段核对包装与产品细节，成片阶段先静音看一遍，再戴耳机完整听一遍。机器负责重排和渲染，节奏、情绪和能否交片由我拍板。'],
];

function Decisions() {
  return (
    <section className="av-act" id="av-decisions">
      <Heading act="04" caption="DIRECTOR’S NOTES" title="关键创作取舍与交付边界">
        做这套工坊时，我一直用同一个标准判断自动化该走多远。下一次改稿时，哪些劳动可以消失，哪些判断必须重新做一遍？
      </Heading>
      <div className="av-decisions">
        {decisions.map(([title, a, b, body], i) => (
          <article key={title}>
            <div><span className="av-mono">取舍 / 0{i+1}</span><h3>{title}</h3></div>
            <div className="av-options"><span><b>A</b>{a}</span><strong><b>B</b>{b}</strong></div>
            <p>{body}</p>
          </article>
        ))}
      </div>
      <div className="av-scope av-glass">
        <div>
          <div className="av-mono"><ArrowDownRight size={16}/> SCOPE & NEXT</div>
          <h3>可以复用的，和必须重拍的。</h3>
          <p>产品功能演示、品牌概念片、数据可视化和多版本商业动效，都有值得复用的画面规则。这套管线擅长让它们在反复修改后，依然保住同一套视觉语言。电影级实拍需要的现场调度，以及真人剧情里一个眼神的分量，仍然要靠摄影、导演和演员共同完成。</p>
          <p><b>下一步</b>把字体、色彩、版式和运动曲线整理成更通用的组件主题包，同时简化字体与素材依赖的配置，让同一份工程换一台机器也能顺利开工。</p>
        </div>
        <svg viewBox="-132 -132 264 264" aria-hidden="true" fill="none" stroke="currentColor">
          {Array.from({length: 84}, (_, i) => <path key={i} d="M0-110Q-84-44-24 20T0 110" opacity=".48" transform={`rotate(${i*360/84})`}/>)}
          {Array.from({length: 120}, (_, i) => <path key={i} d={`M0-127v${i%5 ? 3 : 9}`} transform={`rotate(${i*3})`}/>)}
          <circle r="32" fill="#131418"/><path d="M-8 0H8M0-8V8"/>
        </svg>
      </div>
    </section>
  );
}

export default function AiVideoPipeline({ project, prev, next }: ExperienceProps) {
  return (
    <article data-project-slug={project.slug} data-bg={getThemePreset(project.theme).bg} data-accent={project.accentColor} className="relative z-10 min-h-screen overflow-x-clip pt-24 sm:pt-28 av-site">
      <div className="av-suite">
        <section id="av-monitor" aria-labelledby="av-title">
          <header className="av-hero">
            <div>
              <div className="av-mono"><i className="av-stripes"/>AI 代码化商业视频工坊<span>葛仁佑　/　YUZU</span></div>
              <h1 id="av-title">Motion Engine<em>.</em></h1>
            </div>
            <div className="av-byline">
              <div className="av-mono">葛仁佑　/　YUZU　<span>动效设计 · 视听工程</span></div>
              <p>用代码编排取代手工拖轨的 4K60 商业动效生产工坊</p>
            </div>
          </header>
          <Monitor video={project.video}/>
        </section>
        <ChapterNav/>
        <dl className="av-anchors">
          {anchors.map(([term, title, copy]) => (
            <div key={term}><dt>{term}</dt><dd>{title}</dd><dd>{copy}</dd></div>
          ))}
        </dl>
        <Friction/>
        <Pipeline/>
        <Decisions/>
      </div>
      <ExperienceFooterNav project={project} prev={prev} next={next} />
    </article>
  );
}
