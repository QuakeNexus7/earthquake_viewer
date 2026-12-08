export function Pager({ index, count }: {
  index: number;
  count: number;
}) {
  if (count <= 1)
    return null;
  return <div className="pager">{index + 1}/{count}</div>;
}
