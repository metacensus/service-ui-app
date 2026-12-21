export function spaceSchemaFieldName(name: string): string {
  return name.replace(/^_+/, "").replace(/_/g, " ");
}

export function humanizeSchemaFieldName(name: string): string {
  return spaceSchemaFieldName(name).replace(/\b\w/g, (char) =>
    char.toUpperCase()
  );
}
