import { T, useGT } from "gt-react";
import { useMemo, useState } from "react";
import { dataProfile } from "./dataProfile";

/** Local diagnostics only. A selection here never alters exported or sent data. */
export function DataCheck({ text }: { text: string }) {
  const gt = useGT();
  const profile = useMemo(() => dataProfile(text), [text]);
  const [selected, setSelected] = useState("");
  if (profile.error) {
    return (
      <p role="alert" className="rounded-lg border p-2 text-sm">
        {profile.error === "headers"
          ? gt`Give each column a unique, nonempty heading and import the CSV again.`
          : profile.error === "width"
            ? gt`Data record ${{ record: profile.record }} has a different number of fields than the header. Check separators and quotes.`
            : profile.error === "empty"
              ? gt`Include column names and at least one data record.`
              : gt`Cannot check the entire CSV. Check for an unclosed quote or more than 50,000 records or 512 columns.`}
      </p>
    );
  }
  const field = profile.fields.find((item) => item.name === selected);
  const labels: Record<string, string> = {
    empty: gt`Empty`,
    text: gt`Text`,
    numeric: gt`Numeric`,
    mixed: gt`Mixed`,
  };
  const markers = profile.fields.some((item) => item.markers > 0);
  return (
    <section
      className="min-w-0 space-y-2 rounded-lg border p-3 text-xs"
      aria-label={gt`CSV data check`}
    >
      <div className="flex flex-wrap justify-between gap-2 font-medium">
        <span>{gt`Data records · ${{ count: profile.count }}`}</span>
        <span>{gt`Exact repeats beyond the first · ${{ count: profile.duplicates }}`}</span>
      </div>
      <div className="max-h-60 overflow-auto">
        <table className="w-full text-left tabular-nums">
          <thead className="sticky top-0 bg-background">
            <tr>
              <th className="pr-2">
                <T>Column</T>
              </th>
              <th className="pr-2">
                <T>Looks like</T>
              </th>
              <th className="pr-2">
                <T>Blank</T>
              </th>
              {markers && (
                <th>
                  <T>Possible missing</T>
                </th>
              )}
            </tr>
          </thead>
          <tbody>
            {profile.fields.map((item) => (
              <tr key={item.name} className="border-t">
                <th scope="row" className="max-w-48 py-1 pr-2 font-normal wrap-anywhere">
                  {item.name}
                </th>
                <td className="pr-2">{labels[item.kind]}</td>
                <td>{item.blank}</td>
                {markers && <td>{item.markers}</td>}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {markers && (
        <p>
          <T>Check NA, N/A, NULL, NaN, missing and single dots. These may be real values.</T>
        </p>
      )}
      <label className="block space-y-1">
        <span className="font-medium">
          <T>Check for repeated IDs</T>
        </span>
        <select
          aria-label={gt`Identifier column`}
          className="block w-full min-w-0 rounded-md border bg-background p-2"
          value={field?.name ?? ""}
          onChange={(event) => setSelected(event.target.value)}
        >
          <option value="">
            <T>Choose a column</T>
          </option>
          {profile.fields.map((item) => (
            <option key={item.name} value={item.name}>
              {item.name}
            </option>
          ))}
        </select>
      </label>
      {field && (
        <div role="status" className="space-y-1">
          <p>{gt`Blank IDs · ${{ count: field.blank }}`}</p>
          <p>{gt`Records sharing an ID · ${{ count: field.repeated }}`}</p>
          {field.repeated > 0 && (
            <p>{gt`First affected records, counting from 1 after the header: ${{ records: field.examples.join(", ") }}`}</p>
          )}
          <p>
            <T>IDs are compared as text after trimming spaces. Repeat visits may share an ID.</T>
          </p>
        </div>
      )}
      <p className="text-muted-foreground">
        <T>
          This check runs locally. No rows are removed. Check for sensitive data before sending.
          Numeric summaries can include identifiers.
        </T>
      </p>
    </section>
  );
}
