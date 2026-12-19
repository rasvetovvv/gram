from sqlalchemy import create_engine, text
from app import models
from app.db import Base, _add_missing_columns, _prepare_encrypted_columns

def test_additive_channel_upgrade_preserves_conversations():
    engine = create_engine("sqlite://")
    with engine.begin() as conn:
        Base.metadata.create_all(conn)
        for name in ("published_as_self", "forwarded_channel"):
            conn.execute(text(f"ALTER TABLE messages DROP COLUMN {name}"))
        fields = [c.name for c in models.Message.__table__.columns if not c.nullable]
        values = {k: "1" for k in fields}
        values["content"] = "untouched content"
        cols = ",".join(fields)
        placeholders = ",".join(":" + k for k in fields)
        conn.execute(text(f"INSERT INTO messages({cols}) VALUES({placeholders})"), values)
        for name in ("channel_handle", "discussion_channel_id"):
            conn.execute(text(f"DROP INDEX ix_chats_{name}"))
        for name in ("channel_handle", "channel_description", "channel_reactions", "discussion_channel_id"):
            conn.execute(text(f"ALTER TABLE chats DROP COLUMN {name}"))
        conn.execute(text("ALTER TABLE chat_members DROP COLUMN is_channel_admin"))
        conn.execute(text("INSERT INTO chats(id,title,kind,is_group,is_public,is_secret,created_at,autodelete_seconds) VALUES('abc','Team','group',1,0,0,CURRENT_TIMESTAMP,0)"))
        columns = list(models.ChatMember.__table__.columns)
        values = {c.name: "1" for c in columns if not c.nullable and c.name != 'is_channel_admin'}
        fields = ",".join(values)
        markers = ",".join(":"+k for k in values)
        conn.execute(text(f"INSERT INTO chat_members({fields}) VALUES({markers})"), values)
        for _ in range(2):
            _add_missing_columns(conn)
            _prepare_encrypted_columns(conn)
        assert tuple(conn.execute(text("SELECT title,kind,channel_handle,channel_reactions FROM chats")).one()) == ("Team","group",None,1)
        assert conn.scalar(text("SELECT is_channel_admin FROM chat_members")) == 0

        row = conn.execute(text("SELECT content,published_as_self,forwarded_channel FROM messages")).one()
        assert tuple(row) == ("untouched content", None, None)
