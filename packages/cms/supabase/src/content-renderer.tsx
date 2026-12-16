import React from 'react';

import {
  Config,
  Node,
  RenderableTreeNode,
  Tag,
  parse,
  renderers,
  transform,
} from '@markdoc/markdoc';

/**
 * Gives every heading a stable id so in-page anchors work, matching the
 * behaviour of the Keystatic renderer.
 */
function generateID(
  children: Array<RenderableTreeNode>,
  attributes: Record<string, unknown>,
) {
  if (attributes.id && typeof attributes.id === 'string') {
    return attributes.id;
  }

  return children
    .filter((child) => typeof child === 'string')
    .join(' ')
    .replace(/[?]/g, '')
    .replace(/\s+/g, '-')
    .toLowerCase();
}

const heading = {
  children: ['inline'],
  attributes: {
    id: { type: String },
    level: { type: Number, required: true, default: 1 },
  },
  transform(node: Node, config: Config) {
    const attributes = node.transformAttributes(config);
    const children = node.transformChildren(config);

    // `level` picks the tag name; it must not also be spread onto the element,
    // or it renders as an invalid <h2 level="2"> attribute in the DOM
    const { level: _level, ...rest } = attributes;

    return new Tag(
      `h${node.attributes.level}`,
      { ...rest, id: generateID(children, attributes) },
      children,
    );
  },
};

/**
 * @name SupabaseContentRenderer
 * @description Renders the Markdown stored in blog_posts.content.
 *
 * Unlike the Keystatic renderer -- which receives an already-parsed Markdoc
 * tree from the file reader -- posts authored in the portal arrive as a raw
 * Markdown string, so this parses first.
 *
 * Security: post bodies are written by blog members, but they are still user
 * input rendered on a public page. Markdoc does not evaluate raw HTML (it is
 * emitted as text) and no custom tags are registered here, so a post body
 * cannot inject markup or scripts.
 */
export function SupabaseContentRenderer({ content }: { content: unknown }) {
  if (typeof content !== 'string' || content.trim() === '') {
    return null;
  }

  const transformed = transform(parse(content), {
    nodes: { heading },
  });

  return renderers.react(transformed, React);
}
