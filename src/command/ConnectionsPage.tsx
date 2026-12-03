// The connections, in the settings (Automates et connexions): the access other programs get to Open Space (its MCP).
import { t } from '../i18n/index.ts';
import { useSessions } from '../state/sessions.ts';
import { Copyable } from './Copyable.tsx';
import { claudeMcpCommand, externalMcpConfig } from '../state/triggers.ts';
import { KeyIcon, LinkIcon, PowerIcon, SparklesIcon, TuneIcon } from './Icons.tsx';
import { Row } from './PrefsRow.tsx';
import { Switch } from './Switch.tsx';

/** Whether other programs reach Open Space's MCP server, at which address, and how to add it to them. */
export function AccessGroup() {
  const url = useSessions((s) => s.triggers.externalMcp);
  const setExternalMcp = useSessions((s) => s.setExternalMcp);
  const words = t.automata.access;
  return (
    <section className="cp-prefs__group" aria-label={t.automata.tabs.access}>
      <div className="cp-connections__title">
        <h4 className="cp-prefs__group-title">{t.automata.tabs.access}</h4>
        {url && <button type="button" className="cp-button" data-size="small" title={words.regenerateHint} onClick={() => setExternalMcp(true)}><KeyIcon />{words.regenerate}</button>}
      </div>
      <p className="cp-trigger__note">{words.intro}</p>
      <div className="cp-prefs__card">
        <Row id="access-enabled" icon={<PowerIcon />} title={url ? t.automata.triggers.fields.enabled : words.off} hint={words.local}>
          <Switch checked={!!url} label={words.enable} onChange={(on) => setExternalMcp(on)} />
        </Row>
        {url && (
          <>
            <Row id="access-url" wide icon={<LinkIcon />} title={words.url}><Copyable text={url} /></Row>
            <Row id="access-config" wide icon={<TuneIcon />} title={words.config}><Copyable text={externalMcpConfig(url)} block /></Row>
            <Row id="access-command" wide icon={<SparklesIcon />} title={words.command}><Copyable text={claudeMcpCommand(url)} /></Row>
          </>
        )}
      </div>
    </section>
  );
}
