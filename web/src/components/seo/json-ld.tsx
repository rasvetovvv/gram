import { graph } from "@/lib/seo";

/**
 * One place that turns schema.org nodes into the `<script type="application/ld+json">` a crawler
 * reads. Escaping `<` keeps strings inside the script element even when a node contains it.
 */
export function JsonLd({ nodes }: { nodes: object[] }) {
  return (
    <script
      type="application/ld+json"
      dangerouslySetInnerHTML={{ __html: JSON.stringify(graph(nodes)).replaceAll("<", "\\u003c") }}
    />
  );
}
