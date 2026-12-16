// Pure lookup: the English text is the key, so anything not translated yet
// simply shows in English.
export const fill = (text, values = {}) =>
  text.replace(/\{(\w+)\}/g, (hole, name) =>
    name in values ? String(values[name]) : hole,
  );

export const translate = (language, english, dictionary, values) =>
  fill((language === "am" && dictionary[english]) || english, values);
