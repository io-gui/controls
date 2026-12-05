/** The platform's action key: Cmd (`meta`) on macOS and iOS / iPadOS, Ctrl elsewhere. */
export declare const ACTION_KEY: 'ctrl' | 'meta';
/** Whether a DOM event holds the action key. */
export declare function holdsActionKey(event: {
    ctrlKey: boolean;
    metaKey: boolean;
}): boolean;
