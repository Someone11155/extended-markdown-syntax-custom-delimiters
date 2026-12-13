import { App, Hotkey } from "obsidian";
import { Format } from "src/enums";
import { CustomDelimFormat, DelimiterConfig, PluginSettings } from "src/types";

export const DEFAULT_DELIMITERS: Record<CustomDelimFormat, DelimiterConfig> = {
	[Format.INSERTION]: { char: "+", length: 2 },
	[Format.SPOILER]: { char: "|", length: 2 },
	[Format.SUPERSCRIPT]: { char: "^", length: 1 },
	[Format.SUBSCRIPT]: { char: "~", length: 1 },
	[Format.CUSTOM_SPAN]: { char: "!", length: 2 }
};

export const CUSTOM_DELIM_FORMATS: CustomDelimFormat[] = [
	Format.INSERTION,
	Format.SPOILER,
	Format.SUPERSCRIPT,
	Format.SUBSCRIPT,
	Format.CUSTOM_SPAN
];

const FORMAT_NAMES: Record<CustomDelimFormat, string> = {
	[Format.INSERTION]: "Insertion",
	[Format.SPOILER]: "Spoiler",
	[Format.SUPERSCRIPT]: "Superscript",
	[Format.SUBSCRIPT]: "Subscript",
	[Format.CUSTOM_SPAN]: "Custom span"
};

export const TOGGLE_COMMAND_IDS: Record<CustomDelimFormat, string> = {
	[Format.INSERTION]: "toggle-insertion",
	[Format.SPOILER]: "toggle-spoiler",
	[Format.SUPERSCRIPT]: "toggle-superscript",
	[Format.SUBSCRIPT]: "toggle-subscript",
	[Format.CUSTOM_SPAN]: "toggle-custom-span"
};

/** Delimiter saved in the settings, or the default one. */
export function getDelimiter(settings: PluginSettings, format: CustomDelimFormat): DelimiterConfig {
	return Object.assign({}, DEFAULT_DELIMITERS[format], settings.delimiters && settings.delimiters[format]);
}

/** Turn the text typed in the setting field into a delimiter. */
export function parseDelimiter(text: string): DelimiterConfig {
	return { char: text[0] || "", length: text.length, raw: text };
}

/** Errors block the delimiter from being applied, warnings don't. */
export function checkDelimiter(
	settings: PluginSettings,
	format: CustomDelimFormat,
	delimiter: DelimiterConfig
): { errors: string[], warnings: string[] } {
	let errors: string[] = [],
		warnings: string[] = [],
		{ char, length, raw } = delimiter;

	if (!char) {
		errors.push("구분자를 입력하세요.");
		return { errors, warnings };
	}

	if (length > 3) errors.push("최대 3글자까지 쓸 수 있어요.");
	if (raw && new Set(raw).size > 1)
		errors.push("같은 문자를 반복한 형태만 쓸 수 있어요. (예: ++, ^, !!)");

	if (/\s/.test(char)) errors.push("공백은 구분자로 쓸 수 없어요.");
	else if (/[\p{L}\p{N}]/u.test(char)) errors.push("글자/숫자는 구분자로 쓸 수 없어요.");
	else if (char == "\\") errors.push("\\는 Markdown 이스케이프 문자라 쓸 수 없어요.");
	else if (char == "{" || char == "}")
		errors.push("{ }는 이 플러그인의 태그 문법({tag})에 쓰여서 사용할 수 없어요.");
	else if (char == "=")
		errors.push("=는 하이라이트(==) 문법이 이미 쓰고 있어요.");

	for (let other of CUSTOM_DELIM_FORMATS) {
		if (other != format && getDelimiter(settings, other).char == char)
			errors.push(`${FORMAT_NAMES[other]}에서 이미 "${char}"를 쓰고 있어요.`);
	}

	let markdownClash = ({
		"*": "Obsidian의 *기울임* / **굵게** 문법과 겹쳐요. Obsidian이 먼저 처리해서 이 구분자는 작동하지 않아요.",
		_: "Obsidian의 _기울임_ / __굵게__ 문법과 겹쳐요. Obsidian이 먼저 처리해서 이 구분자는 작동하지 않아요.",
		"`": "인라인 코드(`code`) 문법과 겹쳐서 작동하지 않아요.",
		$: "수식($…$, $$…$$) 문법과 겹쳐서 작동하지 않아요.",
		"#": "#태그 / 줄 맨 앞 # 제목 문법과 겹쳐요.",
		"[": "링크([[…]], […](…)) 문법과 겹쳐요.",
		"]": "링크([[…]], […](…)) 문법과 겹쳐요.",
		"<": "HTML 태그 문법과 겹쳐요.",
		">": "HTML 태그 / 줄 맨 앞 > 인용문 문법과 겹쳐요.",
		"&": "HTML 엔티티(&amp;) 문법과 겹쳐요.",
		":": "줄 맨 앞 :::는 이 플러그인의 fenced div 문법이에요."
	} as Record<string, string>)[char];
	if (markdownClash) warnings.push(markdownClash);

	if (char == "~" && length == 2) warnings.push("~~취소선~~ 문법과 겹쳐서 작동하지 않아요.");
	if (char == "~" && length == 3) warnings.push("줄 맨 앞 ~~~는 코드 블록 시작이에요.");
	if (char == "%" && length >= 2) warnings.push("%%주석%% 문법과 겹쳐서 작동하지 않아요.");
	if (char == "!" && length == 1) warnings.push("![[임베드]] 문법과 겹쳐요.");
	if (char == "|" && length == 1) warnings.push("표의 칸 구분자(|)와 겹쳐요.");
	if ((char == "-" || char == "+") && length == 1) warnings.push(`줄 맨 앞 "${char} "는 목록 기호예요.`);
	if (char == "-" && length == 3) warnings.push("---는 구분선 / 프론트매터 문법이에요.");
	if (".,'\"?;/".includes(char))
		warnings.push("일반 문장에 자주 나오는 문자라 의도치 않게 서식이 적용될 수 있어요.");

	return { errors, warnings };
}

/** Warnings for hotkeys of this format's toggle command that collide with other commands. */
export function checkHotkeys(app: App, commandId: string): string[] {
	try {
		let manager = app.hotkeyManager,
			commands = app.commands.commands,
			keys = (id: string) => (manager.getHotkeys(id) || manager.getDefaultHotkeys(id) || []) as unknown as Hotkey[],
			signature = (hotkey: Hotkey) => [...(hotkey.modifiers || []), (hotkey.key || "").toUpperCase()].join("+"),
			mine = keys(commandId).map(signature),
			warnings: string[] = [];
		for (let id in commands) {
			if (id == commandId) continue;
			for (let hotkey of keys(id)) {
				if (mine.includes(signature(hotkey)))
					warnings.push(`단축키 ${signature(hotkey)}가 "${commands[id].name}" 명령과 겹쳐요.`);
			}
		}
		return warnings;
	} catch (e) {
		return [];
	}
}
