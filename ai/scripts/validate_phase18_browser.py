"""Reuse frozen browser checks with output redirected to Phase 18 only."""
import argparse
from phase18_validation import OUT


def main(scope):
    import phase17_integration
    phase17_integration.OUT=OUT
    if scope=='inference':
        import validate_phase17_browser as checks
    elif scope=='demo':
        import validate_phase17_demo as checks
    else:
        raise ValueError(scope)
    checks.OUT=OUT
    checks.main()


if __name__=='__main__':
    parser=argparse.ArgumentParser(description=__doc__)
    parser.add_argument('scope',choices=['inference','demo'])
    main(parser.parse_args().scope)
