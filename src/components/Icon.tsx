interface Props {
  src: string;
  size?: number;
}
export function Icon({ src, size = 24 }: Props) {
  const url = `url("${src}")`;
  return (<span className="icon" aria-hidden="true" style={{ width: size, height: size, WebkitMaskImage: url, maskImage: url }}/>);
}
