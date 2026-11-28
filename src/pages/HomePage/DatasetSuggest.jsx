import { useState, useEffect, useMemo, useRef } from "react";
import { AutoComplete, Input, Typography } from "antd";
import { useNavigate } from "react-router-dom";
import axios from "axios";
import { debounce } from "lodash";
import Highlighter from "react-highlight-words";
import config from "../../config";

const { Text } = Typography;

// Suggestions need a couple of characters to be meaningful.
const MIN_QUERY = 2;
const LIMIT = 10;

// Search box of the home page: picking a suggested dataset opens its page,
// pressing Enter or the button searches the dataset list for the text.
const DatasetSuggest = ({ placeholder }) => {
  const navigate = useNavigate();
  const [value, setValue] = useState("");
  const [datasets, setDatasets] = useState([]);
  const selected = useRef(false);
  const latest = useRef(0);

  const fetchSuggestions = useMemo(
    () =>
      debounce((q) => {
        const req = ++latest.current;
        axios(
          `${config.dataApi}dataset?q=${encodeURIComponent(
            q
          )}&limit=${LIMIT}&full=false`
        )
          .then((res) => {
            if (req === latest.current) setDatasets(res?.data?.result || []);
          })
          .catch(() => {
            if (req === latest.current) setDatasets([]);
          });
      }, 300),
    []
  );

  useEffect(() => () => fetchSuggestions.cancel(), [fetchSuggestions]);

  const onChange = (text) => {
    setValue(text);
    const q = (text || "").trim();
    if (q.length >= MIN_QUERY) {
      fetchSuggestions(q);
    } else {
      fetchSuggestions.cancel();
      latest.current++;
      setDatasets([]);
    }
  };

  const onSelect = (key) => {
    selected.current = true;
    navigate(`/dataset/${key}`);
  };

  // Enter on a highlighted suggestion fires both onSelect and the search, in no
  // guaranteed order, so the search waits a tick and gives way to a selection.
  const onSearch = (text) => {
    setTimeout(() => {
      if (selected.current) return;
      const q = (text || "").trim();
      navigate(q ? `/dataset?q=${encodeURIComponent(q)}` : "/dataset");
    }, 0);
  };

  const words = value.trim().split(/\s+/).filter(Boolean);
  const highlight = (text) => (
    <Highlighter
      highlightStyle={{ fontWeight: "bold", padding: 0, background: "none" }}
      searchWords={words}
      autoEscape
      textToHighlight={text || ""}
    />
  );

  const options = datasets.map((d) => ({
    value: String(d.key),
    label: (
      <div style={{ whiteSpace: "normal" }}>
        <div
          style={{
            display: "-webkit-box",
            WebkitLineClamp: 2,
            WebkitBoxOrient: "vertical",
            overflow: "hidden",
          }}
        >
          {d.alias && <>{highlight(d.alias)}: </>}
          {highlight(d.title)}
        </div>
        <Text type="secondary" style={{ fontSize: "0.85em" }}>
          [{d.key}] {d.origin}
          {d.version ? ` · ${d.version}` : ""}
          {d.size ? ` · ${d.size.toLocaleString()} records` : ""}
        </Text>
      </div>
    ),
  }));

  return (
    <AutoComplete
      style={{ width: "100%" }}
      value={value}
      options={options}
      onChange={onChange}
      onSelect={onSelect}
    >
      <Input.Search
        placeholder={placeholder}
        enterButton="Search"
        size="large"
        allowClear
        onSearch={onSearch}
      />
    </AutoComplete>
  );
};

export default DatasetSuggest;
