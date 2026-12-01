import { Story } from '../model';
import { layoutGraph } from './layoutGraph';
import { estimateSize } from './metrics';

/** Automatic positions for every node. `collapsed` cards are laid out at their smaller height. */
export function layoutStory(story: Story, collapsed: Set<string> = new Set()) {
  const sized = story.nodes.map((n) => ({ id: n.id, ...estimateSize(n, collapsed.has(n.id)) }));
  return layoutGraph(sized, story.edges.map((e) => ({ from: e.from, to: e.to })));
}
