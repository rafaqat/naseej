require "test_helper"

class ReferenceLoaderTest < ActiveSupport::TestCase
  setup do
    @dir = Pathname(Dir.mktmpdir)
    FileUtils.cp(Dir[Pathname(file_fixture_path).join("reference", "*.json")], @dir)
    @loader = ReferenceLoader.new(@dir)
    @loader.call
  end

  teardown { FileUtils.rm_rf(@dir) }

  def write_embeddings(vectors, dim: 384)
    @dir.join("embeddings.json").write({ model: "BAAI/bge-small-en-v1.5", dim: dim, vectors: vectors }.to_json)
  end

  test "without embeddings.json nothing is loaded" do
    assert_nil @loader.load_embeddings
    assert_equal 0, Concept.where.not(embedding: nil).count
  end

  test "loads vectors by uri and clears vectors that a later file no longer has" do
    door, wall = "ifc4x3:Pset_DoorCommon.FireRating", "ifc4x3:Pset_WallCommon.IsExternal"
    write_embeddings({ door => FakeWorker.axis(0), wall => FakeWorker.axis(1), "ifc4x3:Unknown.Concept" => FakeWorker.axis(2) })
    assert_equal 2, @loader.load_embeddings
    assert_equal 1.0, Concept.find_by!(uri: door).embedding[0]

    write_embeddings({ wall => FakeWorker.axis(3) })
    assert_equal 1, @loader.load_embeddings
    assert_equal [ [ wall, 1.0 ] ], Concept.where.not(embedding: nil).map { |c| [ c.uri, c.embedding[3] ] }
  end

  test "a file with the wrong dimensions is rejected" do
    write_embeddings({ "ifc4x3:Pset_DoorCommon.FireRating" => [ 0.1, 0.2 ] }, dim: 2)
    assert_raises(ReferenceLoader::Invalid) { @loader.load_embeddings }
    write_embeddings({ "ifc4x3:Pset_DoorCommon.FireRating" => [ 0.1, 0.2 ] })
    assert_raises(ReferenceLoader::Invalid) { @loader.load_embeddings }
  end
end
