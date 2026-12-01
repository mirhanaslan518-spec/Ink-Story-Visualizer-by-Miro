import { memo, useContext } from 'react';
import { Handle, NodeProps, Position } from 'reactflow';
import { KIND_LABEL, SECTION_LABEL, SectionKind, StoryNode } from '../model';
import { hasBody, MAX_LINES, MAX_TAGS } from '../layout/metrics';
import { VarFocusContext } from '../varFocus';
import { StyleContext } from '../styleContext';
import { mentions } from '../variables';

export interface NodeData {
  node: StoryNode;
}

const HIGHLIGHTABLE = new Set(['changes', 'checks', 'variables']);
const NOUN: Record<SectionKind, [string, string]> = {
  variables: ['variable', 'variables'],
  text: ['line', 'lines'],
  tags: ['tag', 'tags'],
  calls: ['call', 'calls'],
  checks: ['check', 'checks'],
  changes: ['change', 'changes'],
  diverts: ['divert', 'diverts'],
};

function StoryNodeView({ data, selected }: NodeProps<NodeData>) {
  const { node } = data;
  const focus = useContext(VarFocusContext);
  const { colorFor, collapsed, toggle, flash } = useContext(StyleContext);

  const color = colorFor(node);
  const body = hasBody(node);
  const isCollapsed = body && collapsed.has(node.id);

  const isSet = !!focus.name && focus.sets.has(node.id);
  const isCheck = !!focus.name && focus.checks.has(node.id);
  const involved = isSet || isCheck || node.kind === 'start';
  const dim = !!focus.name && !involved;
  const sub =
    node.kind !== 'choice' ? '' : node.fallback ? 'fallback' : node.sticky ? 'sticky' : 'once';
  const pill = isSet && isCheck ? 'sets · checks' : isSet ? 'sets' : isCheck ? 'checks' : '';

  const summary = node.sections
    .filter((s) => s.lines.length > 0)
    .map((s) => `${s.lines.length} ${NOUN[s.kind][s.lines.length === 1 ? 0 : 1]}`)
    .join(' · ');

  return (
    <div
      className={`card ${selected ? 'card--selected' : ''} ${dim ? 'card--dim' : ''} ${flash.has(node.id) ? 'card--flash' : ''}`}
      style={{ ['--accent' as string]: color }}
    >
      {/* the first two handles are the normal top/bottom ones; the side ones carry loops */}
      <Handle type="target" position={Position.Top} />
      <Handle type="source" position={Position.Bottom} />
      <Handle id="loop-in" type="target" position={Position.Right} style={{ top: '35%' }} />
      <Handle id="loop-out" type="source" position={Position.Right} style={{ top: '65%' }} />

      <div className="card__head">
        <div className="card__row">
          <span className="card__kind">
            <i className="card__dot" />
            {KIND_LABEL[node.kind]}
            {sub && <span className="card__sub">· {sub}</span>}
          </span>
          {pill && <span className="card__pill">{pill}</span>}
          {body && (
            <button
              className={`card__toggle nodrag ${isCollapsed ? '' : 'card__toggle--open'}`}
              title={isCollapsed ? 'Expand' : 'Collapse'}
              onClick={(e) => { e.stopPropagation(); toggle(node.id); }}
            >
              ›
            </button>
          )}
        </div>
        <div className="card__title" title={node.title}>{node.title}</div>
      </div>

      {isCollapsed && <div className="card__summary">{summary}</div>}

      {!isCollapsed &&
        node.sections
          .filter((s) => s.lines.length > 0)
          .map((s, i) => {
            if (s.kind === 'tags') {
              return (
                <div className="card__section" key={i}>
                  <div className="card__label">{SECTION_LABEL.tags}</div>
                  <div className="card__tags">
                    {s.lines.slice(0, MAX_TAGS).map((t, j) => <span className="card__tag" key={j} title={t}>#{t}</span>)}
                  </div>
                  {s.lines.length > MAX_TAGS && <div className="card__more">+{s.lines.length - MAX_TAGS} more</div>}
                </div>
              );
            }
            const shown = s.lines.slice(0, MAX_LINES);
            const hidden = s.lines.length - shown.length;
            return (
              <div className="card__section" key={i}>
                <div className="card__label">{SECTION_LABEL[s.kind]}</div>
                {shown.map((l, j) => {
                  const hit = !!focus.name && HIGHLIGHTABLE.has(s.kind) && mentions(l, focus.name);
                  return (
                    <div
                      className={`card__line card__line--${s.kind} ${hit ? 'card__line--hit' : ''}`}
                      key={j}
                      title={l}
                    >
                      {l}
                    </div>
                  );
                })}
                {hidden > 0 && <div className="card__more">+{hidden} more</div>}
              </div>
            );
          })}
    </div>
  );
}

export default memo(StoryNodeView);
