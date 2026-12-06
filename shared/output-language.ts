export function languageInstruction(lang?:'en'|'zh'){
 return lang==='en'?'\nWrite all generated prose in English. Retain JSON keys, enumerated codes, names and verbatim evidence in their original form.':'\n以中文撰写所有生成的正文、建议和说明。保留 JSON 字段、枚举代码、专有名称和逐字引文。';
}
