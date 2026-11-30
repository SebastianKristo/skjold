// Round member avatar for «Se sammen»: picture, household emoji or the first letter on a colour from the name.
import { useState } from 'react';
import { mediaUrl } from '../api/client';
import type { PartyMember } from '../api/party';
import { hueFor } from '../utils/format';

export function PartyAvatar({ member, size = 32 }: { member: Pick<PartyMember, 'name' | 'avatarUrl' | 'avatar' | 'online'>; size?: number }) {
  const [broken, setBroken] = useState(false);
  const src = mediaUrl(member.avatarUrl);
  const style = { width: size, height: size, fontSize: Math.round(size * 0.46) };
  const cls = `pavatar ${member.online === false ? 'is-away' : ''}`;
  if (src && !broken) return <img className={cls} style={style} src={src} alt="" onError={() => setBroken(true)} />;
  if (member.avatar?.kind === 'emoji')
    return (
      <span className={cls} style={{ ...style, background: member.avatar.bg }} aria-hidden>
        {member.avatar.value}
      </span>
    );
  return (
    <span className={cls} style={{ ...style, background: `hsl(${hueFor(member.name)} 42% 34%)` }} aria-hidden>
      {member.name.slice(0, 1).toUpperCase()}
    </span>
  );
}
