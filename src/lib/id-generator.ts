const randomDigits = (count: number): string =>
  Array.from({ length: count }, () => Math.floor(Math.random() * 10)).join('');

export function generateLeaderCode(): string {
  return `M${randomDigits(5)}B`;
}

export function generateGroupCode(): string {
  return `B${randomDigits(6)}M`;
}
