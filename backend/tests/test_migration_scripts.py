import pytest

from tests.support.migrations import ALEMBIC_DIR, ALEMBIC_INI, script_directory

pytestmark = pytest.mark.stage(2)


def test_ac_2_4_alembic_files_exist():
    assert ALEMBIC_INI.is_file()
    assert (ALEMBIC_DIR / "env.py").is_file()


def test_ac_2_4_migrations_have_single_head():
    assert len(script_directory().get_heads()) == 1


def test_ac_2_4_every_revision_defines_upgrade_and_downgrade():
    revisions = list(script_directory().walk_revisions("base", "heads"))
    assert revisions
    for revision in revisions:
        assert callable(getattr(revision.module, "upgrade", None)), revision.revision
        assert callable(getattr(revision.module, "downgrade", None)), revision.revision


def test_ac_2_4_revision_chain_reaches_base():
    revisions = list(script_directory().walk_revisions("base", "heads"))
    roots = [r for r in revisions if r.down_revision is None]
    assert len(roots) == 1
