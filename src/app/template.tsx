// A template (unlike a layout) is made fresh on every page change. Part 26: each page fades in (opacity only: a moving
// transform would trap the fixed Book bar and sheets). Part 27: where the browser runs view transitions
// (components/ViewTransitions.tsx), they do the cross-fade instead, and globals.css switches this fade off.
export default function Template({ children }: { children: React.ReactNode }) {
  return <div className="page-enter">{children}</div>;
}
