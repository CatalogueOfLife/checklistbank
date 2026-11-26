import React, { useState, useEffect, useMemo } from "react";
import axios from "axios";

import withRouter from "../../withRouter";
import config from "../../config";
import PageContent from "../../components/PageContent";

import Layout from "../../components/LayoutNew";

import { renderMarkdown, TableOfContents } from "./markdown";

import "./About.css";

const About = ({
  match: {
    params: { mdFile },
  },
  location,
}) => {
  const [md, setMd] = useState(null);

  useEffect(() => {
    if (mdFile) {
      getData();
    }
  }, [mdFile]);

  const getData = async () => {
    try {
      const res = await axios(`/about-md/${mdFile}.md`).then((res) => res.data);
      // substitute environment-dependent placeholders (e.g. the GBIF web URL,
      // which points to the test registry on dev and the live one on prod)
      setMd(res.replaceAll("{{GBIF_URL}}", config.gbifUrl));
    } catch (error) {
      console.log(error);
    }
  };

  const { html, headings } = useMemo(() => renderMarkdown(md), [md]);

  // the markdown loads asynchronously, so a #hash in the URL is not resolved by
  // the browser on first load - scroll to it ourselves once the content is in
  useEffect(() => {
    if (!html || !location?.hash) return;
    const id = decodeURIComponent(location.hash.slice(1));
    const el = document.getElementById(id);
    if (el) {
      el.scrollIntoView();
    }
  }, [html, location?.hash]);

  return (
    <Layout
      openKeys={["about"]}
      selectedKeys={[`about/${mdFile}`]}
      title={`About - ${mdFile}`}
    >
      <PageContent>
        {headings.length > 1 && <TableOfContents headings={headings} />}
        <div
          className="md-content"
          dangerouslySetInnerHTML={{ __html: html }}
        ></div>
      </PageContent>
    </Layout>
  );
};

export default withRouter(About);
