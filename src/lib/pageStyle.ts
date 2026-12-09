/** Page icons (emoji, grouped and searchable) and cover colours for Notes pages. */

export interface EmojiGroup {
    name: string;
    /** "emoji keywords…" pairs, searched by keyword. */
    items: [string, string][];
}

export const EMOJI_GROUPS: EmojiGroup[] = [
    { name: 'Documents', items: [
        ['📄', 'page document doc'], ['📝', 'memo note write'], ['📘', 'book blue'], ['📗', 'book green'], ['📕', 'book red'],
        ['📙', 'book orange'], ['📓', 'notebook'], ['📒', 'ledger notebook'], ['📚', 'books library study reading'], ['🗂️', 'dividers index'],
        ['📁', 'folder'], ['📂', 'folder open'], ['🗒️', 'notepad spiral'], ['📋', 'clipboard list'], ['📌', 'pin pushpin'],
        ['📎', 'paperclip attach'], ['🔖', 'bookmark'], ['🏷️', 'label tag'], ['📰', 'newspaper news'], ['✉️', 'envelope email mail letter'],
    ] },
    { name: 'Work', items: [
        ['💼', 'briefcase work job'], ['📊', 'chart bar stats'], ['📈', 'chart up growth'], ['📉', 'chart down'], ['🗓️', 'calendar spiral'],
        ['📅', 'calendar date'], ['⏰', 'alarm clock time'], ['⏳', 'hourglass time'], ['✅', 'check done tick task'], ['☑️', 'checkbox'],
        ['🎯', 'target goal aim'], ['🚀', 'rocket launch ship'], ['💡', 'idea bulb light'], ['🧠', 'brain think learn'], ['🛠️', 'tools build fix'],
        ['⚙️', 'gear settings config'], ['💻', 'laptop computer code'], ['🖥️', 'desktop computer'], ['⌨️', 'keyboard'], ['🐞', 'bug'],
        ['🧪', 'test lab experiment'], ['🔒', 'lock secure private'], ['🔑', 'key password'], ['☁️', 'cloud'], ['🔗', 'link chain'],
        ['💬', 'chat speech comment'], ['📞', 'phone call'], ['🤝', 'handshake meeting deal'], ['🏆', 'trophy win'], ['💰', 'money bag budget'],
        ['🧾', 'receipt invoice'], ['🧩', 'puzzle piece'], ['🎓', 'graduation school study'], ['✏️', 'pencil edit draft'], ['🖊️', 'pen write'],
    ] },
    { name: 'Life', items: [
        ['🏠', 'home house'], ['🏡', 'house garden'], ['❤️', 'heart love'], ['⭐', 'star favourite'], ['🔥', 'fire hot'],
        ['✨', 'sparkles magic new'], ['🎉', 'party celebrate'], ['🎁', 'gift present birthday'], ['🎨', 'art palette design'], ['🎵', 'music note song'],
        ['🎬', 'film movie'], ['📷', 'camera photo'], ['🎮', 'game controller'], ['📖', 'book open read'], ['✈️', 'plane travel trip flight'],
        ['🧳', 'luggage travel'], ['🗺️', 'map'], ['🌍', 'globe world earth'], ['🏃', 'run running exercise'], ['🏋️', 'gym weights fitness'],
        ['🧘', 'yoga meditate calm'], ['💊', 'pill health medicine'], ['🛒', 'cart shopping groceries'], ['🧹', 'broom clean chores'], ['🐶', 'dog pet'],
        ['🐱', 'cat pet'], ['👶', 'baby'], ['👪', 'family'], ['🙂', 'smile happy face'], ['😎', 'cool sunglasses'],
    ] },
    { name: 'Nature & food', items: [
        ['🌱', 'seedling plant grow'], ['🌳', 'tree'], ['🌸', 'flower blossom'], ['🌻', 'sunflower'], ['🍀', 'clover luck'],
        ['🌙', 'moon night'], ['☀️', 'sun day'], ['🌈', 'rainbow'], ['❄️', 'snow winter'], ['🌊', 'wave ocean sea'],
        ['☕', 'coffee tea cafe'], ['🍕', 'pizza food'], ['🍎', 'apple fruit'], ['🥗', 'salad food healthy'], ['🍰', 'cake dessert'],
        ['🍳', 'cooking recipe egg'], ['🍷', 'wine drink'], ['🍜', 'noodles ramen food'],
    ] },
    { name: 'Symbols', items: [
        ['❗', 'important exclamation'], ['❓', 'question'], ['⚠️', 'warning'], ['🚫', 'no forbidden'], ['🔴', 'red circle'],
        ['🟠', 'orange circle'], ['🟡', 'yellow circle'], ['🟢', 'green circle'], ['🔵', 'blue circle'], ['🟣', 'purple circle'],
        ['⚫', 'black circle'], ['⚪', 'white circle'], ['♻️', 'recycle'], ['➕', 'plus add'], ['💯', 'hundred perfect'],
    ] },
];

export const ALL_EMOJIS = EMOJI_GROUPS.flatMap((g) => g.items.map(([e]) => e));

/** Cover colours: the same names the API accepts. */
export const COVERS = ['gray', 'blue', 'purple', 'green', 'orange', 'pink', 'teal', 'brown', 'red', 'sunset', 'ocean', 'forest'] as const;
export type Cover = typeof COVERS[number];
