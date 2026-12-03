// The identity of the app, defined once. Everything that names the app to the OS (the window, the Wayland app id, later the
// keyring entries) or to the disk (the data folder) takes its value from here, and shared/product.test.ts fails on a one-byte
// difference with the copies that cannot import this module: src-tauri/tauri.conf.json, src-tauri/Cargo.toml and the consts
// of src-tauri/src/lib.rs. There is no colour here: the window background has a single source, --color-bg in src/design/tokens.css.

/** Product name, shown in the window title. */
export const PRODUCT_NAME = 'TheCompany';

/** Application identifier: the GTK application id on Wayland and the prefix of keyring entries. Always lowercase. */
export const APP_ID = 'io.github.ilpanich.thecompany';

/** Name of the data folder under the user's home when neither OFFICE_DIR nor THECOMPANY_DIR is set. */
export const DATA_DIR_NAME = '.thecompany';

/** Cargo package name and binary name: the product name, lowercased. */
export const PACKAGE_NAME = 'thecompany';
