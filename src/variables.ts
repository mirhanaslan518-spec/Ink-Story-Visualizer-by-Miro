// Which nodes declare, change and check each variable?
import { Story, VariableDecl } from './model';

export interface VarUsage extends VariableDecl {
  sets: string[]; // ids of nodes that change it (~ money -= 20)
  checks: string[]; // ids of nodes that check it (+ {money > 5} [..], { money > 5: ..})
}

const escapeRe = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
const stripStrings = (s: string) => s.replace(/"[^"]*"/g, '""');

/** Does this line mention the variable as a whole word (not inside a string, not as "x.name")? */
export function mentions(line: string, name: string): boolean {
  return new RegExp(`(?<![\\w.])${escapeRe(name)}(?!\\w)`).test(stripStrings(line));
}

/** The variable a change line assigns to: "money -= 20" -> "money". Temp variables give null. */
export function assignedName(line: string): string | null {
  if (/^temp\s/.test(line)) return null;
  const m = /^([A-Za-z_]\w*)\s*(?:=(?!=)|\+=|-=|\*=|\/=|%=|\+\+|--)/.exec(line);
  return m ? m[1] : null;
}

export function computeVariableUsage(story: Story): VarUsage[] {
  const usage = new Map<string, VarUsage>();
  for (const v of story.variables) usage.set(v.name, { ...v, sets: [], checks: [] });
  if (usage.size === 0) return [];

  const names = [...usage.keys()];
  for (const node of story.nodes) {
    for (const sec of node.sections) {
      if (sec.kind === 'changes') {
        for (const line of sec.lines) {
          const name = assignedName(line);
          const u = name ? usage.get(name) : undefined;
          if (u && !u.sets.includes(node.id)) u.sets.push(node.id);
        }
      } else if (sec.kind === 'checks') {
        for (const line of sec.lines) {
          for (const name of names) {
            const u = usage.get(name)!;
            if (!u.checks.includes(node.id) && mentions(line, name)) u.checks.push(node.id);
          }
        }
      }
    }
  }
  return [...usage.values()];
}
