export function ConnectionList({
  nodes,
  links,
  filter,
}: {
  nodes: { id: string; label: string }[];
  links: { from: string; to: string }[];
  filter: string;
}) {
  const byId = new Map(nodes.map((node) => [node.id, node.label]));
  const matches = nodes.filter((node) => node.label.toLowerCase().includes(filter.trim().toLowerCase()));
  if (!matches.length)
    return (
      <p role="status" className="p-5 text-sm">
        {nodes.length ? 'No equipment matches this search.' : 'No equipment configured.'}
      </p>
    );
  return (
    <section aria-label="Equipment connections" className="overflow-auto divide-y text-sm">
      {matches.map((node) => {
        const inputs = links
          .filter((l) => l.to === node.id)
          .map((l) => byId.get(l.from) || 'Unknown connection');
        const outputs = links
          .filter((l) => l.from === node.id)
          .map((l) => byId.get(l.to) || 'Unknown connection');
        return (
          <article key={node.id} className="grid gap-2 p-4 md:grid-cols-3 [overflow-wrap:anywhere]">
            <h2 className="font-semibold">{node.label}</h2>
            <p>
              <span className="block text-xs text-muted-foreground">From</span>
              {inputs.join(', ') || 'None'}
            </p>
            <p>
              <span className="block text-xs text-muted-foreground">To</span>
              {outputs.join(', ') || 'None'}
            </p>
          </article>
        );
      })}
    </section>
  );
}
