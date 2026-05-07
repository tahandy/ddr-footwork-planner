from ddr_footwork.costs import LinearCostModel


def test_cost_matches_score_total():
    model = LinearCostModel()
    features = {
        "lf_move": 2.0,
        "action_jack": 1.0,
        "unknown_feature": 5.0,
    }

    total, weighted = model.score(features)

    assert model.cost(features) == total
    assert model.weighted_features(features) == weighted
    assert weighted["unknown_feature"] == 0.0
