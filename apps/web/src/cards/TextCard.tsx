import Markdown, { type Components } from 'react-markdown';
import { useMemo, type ReactElement } from 'react';
import { FLOW_CLASS } from '@gobbit/shared/rich-text';
import { BODY_REMARK_PLUGINS } from './body-plugins';
import { useTextDetection } from './text-detection';
import './rich-text.css';

const components: Components = {
  a: ({ node: _node, ...props }) => <a {...props} target="_blank" rel="noopener noreferrer" />,
  p: ({ node: _node, ...props }) => <p {...props} dir="auto" />,
  ul: ({ node: _node, ...props }) => <ul {...props} dir="auto" />,
  ol: ({ node: _node, ...props }) => <ol {...props} dir="auto" />,
  li: ({ node: _node, ...props }) => <li {...props} dir="auto" />,
  h1: ({ node: _node, ...props }) => <h1 {...props} dir="auto" />,
  h2: ({ node: _node, ...props }) => <h2 {...props} dir="auto" />,
  h3: ({ node: _node, ...props }) => <h3 {...props} dir="auto" />,
  h4: ({ node: _node, ...props }) => <h4 {...props} dir="auto" />,
  h5: ({ node: _node, ...props }) => <h5 {...props} dir="auto" />,
  h6: ({ node: _node, ...props }) => <h6 {...props} dir="auto" />,
  blockquote: ({ node: _node, ...props }) => <blockquote {...props} dir="auto" />,
};

/**
 * Renders markdown body content with security and text direction support. Inside Browse a
 * text-detection context (D340) adds its plugin after the body plugins and its components.
 */
export function TextCard({
  body,
  skipHtml = true,
}: {
  body: string;
  skipHtml?: boolean;
}): ReactElement {
  const detection = useTextDetection();
  const [remarkPlugins, merged] = useMemo(
    () =>
      detection
        ? [
            [...BODY_REMARK_PLUGINS, ...detection.remarkPlugins],
            { ...components, ...detection.components },
          ]
        : [BODY_REMARK_PLUGINS, components],
    [detection],
  );
  return (
    <div className={`text-card ${FLOW_CLASS}`}>
      <Markdown skipHtml={skipHtml} remarkPlugins={remarkPlugins} components={merged}>
        {body}
      </Markdown>
    </div>
  );
}
